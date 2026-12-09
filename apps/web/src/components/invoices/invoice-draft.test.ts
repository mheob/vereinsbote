import { describe, expect, it } from 'vite-plus/test';

import type { DocumentType } from '@/server/invoices/limits';
import { MAX_INVOICES_PER_RUN } from '@/server/invoices/limits';
import type { PartnerChoice } from '@/server/invoices/suggest';

import type { InvoiceDraft } from './invoice-draft';
import {
	admitsFile,
	amountNotTaken,
	applyReading,
	assignableFiles,
	assignFile,
	blocksOf,
	buyerOf,
	confirmationOf,
	draftsFromFiles,
	EMPTY_RUN,
	focusAfterRemoval,
	formatAmountInput,
	numbersOf,
	parseAmountInput,
	partnerCount,
	requiredOf,
	shownValues,
	updateDraft,
	warningsOf,
	withoutFiles,
	withSent,
	withUncheckedNumbers,
	withUploadedFile,
} from './invoice-draft';
import type { ReadInvoice } from './read/invoice-xml';
import type { DroppedFile } from './read/pairing';
import type { FileReading } from './read/read-invoice-file';

const INVOICE: ReadInvoice = {
	buyerEmail: 'Buchhaltung@Firma.example',
	buyerId: 'K-1',
	buyerName: 'Firma Beispiel',
	currency: 'EUR',
	date: '2027-03-12',
	dueDate: '2027-03-26',
	number: 'RE-1',
	payable: '1234.56',
	root: 'ublInvoice',
	typeCode: '380',
};

const PARTNER: PartnerChoice = {
	address: 'buchhaltung@firma.example',
	block: null,
	contactId: '7d1c2f4e-5a6b-4c8d-9e0f-1a2b3c4d5e6f',
	customerNumber: 'K-1',
	displayName: 'Firma Beispiel',
	email: 'buchhaltung@firma.example',
	invoiceEmail: null,
};

const ALL_KEYS = ['invoice.amount', 'invoice.date', 'invoice.dueDate', 'invoice.number'];
const CONTEXT = { documentType: 'invoice', requiredKeys: ALL_KEYS } as const;

/**
 * A PDF of the run.
 *
 * @param name Its name, also its id.
 * @returns The file.
 */
function pdf(name: string): DroppedFile {
	return { id: name, name, type: 'application/pdf' };
}

/**
 * An XML file of the run.
 *
 * @param name Its name, also its id.
 * @returns The file.
 */
function xml(name: string): DroppedFile {
	return { id: name, name, type: 'application/xml' };
}

/**
 * A reading of a file with the invoice above.
 *
 * @param changes What differs from the invoice above.
 * @returns The reading.
 */
function reading(changes: Partial<ReadInvoice> = {}): FileReading {
	return { invoice: { ...INVOICE, ...changes }, ok: true, source: 'xml' };
}

/**
 * The first invoice of a list.
 *
 * @param drafts The invoices.
 * @returns The first one.
 * @throws {Error} When there is none.
 */
function firstOf(drafts: readonly InvoiceDraft[]): InvoiceDraft {
	const [draft] = drafts;
	if (draft === undefined) throw new Error('No invoice.');
	return draft;
}

/**
 * The invoice of files dropped first, not read.
 *
 * @param files Its files.
 * @returns The invoice.
 */
function newDraftOf(files: readonly DroppedFile[]): InvoiceDraft {
	return firstOf(draftsFromFiles([], files));
}

/**
 * The first invoice of the files, read.
 *
 * @param files The files of the run.
 * @param read The reading of its file.
 * @param documentType The occasion's document type.
 * @returns The invoice.
 */
function readDraft(
	files: readonly DroppedFile[],
	read: FileReading = reading(),
	documentType: DocumentType = 'invoice',
): InvoiceDraft {
	return applyReading(newDraftOf(files), read, documentType);
}

/**
 * An invoice that can be confirmed: read and with its partner.
 *
 * @param name The stem of its files.
 * @param number Its number.
 * @returns The invoice.
 */
function readyDraft(name: string, number: string): InvoiceDraft {
	const draft = readDraft([pdf(`${name}.pdf`), xml(`${name}.xml`)], reading({ number }));
	return { ...draft, partner: PARTNER };
}

describe(draftsFromFiles, () => {
	it('makes one invoice of a PDF and an XML of the same name', () => {
		const drafts = draftsFromFiles([], [pdf('a.pdf'), xml('A.xml')]);

		expect(drafts).toHaveLength(1);
		expect(drafts[0]?.files).toStrictEqual({ pdf: pdf('a.pdf'), xml: xml('A.xml') });
		expect(drafts[0]?.reading).toBe('pending');
		expect(drafts[0]?.partner).toBeNull();
		expect(drafts[0]?.values.currency).toBe('EUR');
	});

	it('adds a later file as a second invoice and keeps the first one', () => {
		const first = newDraftOf([pdf('a.pdf'), xml('a.xml')]);
		const edited = { ...first, values: { ...first.values, note: 'Danke!' } };
		const drafts = draftsFromFiles([edited], [pdf('a.pdf'), xml('a.xml'), pdf('b.pdf')]);

		expect(drafts).toHaveLength(2);
		expect(drafts[0]).toBe(edited);
		expect(drafts[1]?.files).toStrictEqual({ pdf: pdf('b.pdf'), xml: null });
	});

	it('pairs a later XML with an earlier PDF, keeps its values and reads it again', () => {
		const read = { ...readDraft([pdf('a.pdf')]), partner: PARTNER };
		const drafts = draftsFromFiles([read], [pdf('a.pdf'), xml('a.xml')]);

		expect(drafts).toHaveLength(1);
		expect(drafts[0]).toMatchObject({
			files: { pdf: pdf('a.pdf'), xml: xml('a.xml') },
			key: read.key,
			partner: PARTNER,
			reading: 'pending',
			values: read.values,
		});
	});

	it('drops a removed file and an invoice left without files', () => {
		const drafts = draftsFromFiles([], [pdf('a.pdf'), xml('a.xml'), pdf('b.pdf')]);
		const left = draftsFromFiles(drafts, [pdf('a.pdf')]);

		expect(left).toHaveLength(1);
		expect(left[0]?.files).toStrictEqual({ pdf: pdf('a.pdf'), xml: null });
		expect(left[0]?.reading).toBe('pending');
	});

	it('makes no more than the most invoices of a run', () => {
		const files = Array.from({ length: MAX_INVOICES_PER_RUN + 1 }, (_, index) =>
			pdf(`r${index}.pdf`),
		);

		expect(draftsFromFiles([], files)).toHaveLength(MAX_INVOICES_PER_RUN);
	});
});

describe(assignFile, () => {
	it('moves the XML of another invoice to an invoice with a PDF only', () => {
		const drafts = draftsFromFiles([], [pdf('a.pdf'), xml('b.xml')]);
		const first = firstOf(drafts);

		expect(assignableFiles(drafts, first.key)).toStrictEqual([xml('b.xml')]);

		const assigned = assignFile(drafts, first.key, 'b.xml');

		expect(assigned).toHaveLength(1);
		expect(assigned[0]?.files).toStrictEqual({ pdf: pdf('a.pdf'), xml: xml('b.xml') });
		expect(assigned[0]?.reading).toBe('pending');
	});

	it('offers no file to an invoice with both files', () => {
		const drafts = draftsFromFiles([], [pdf('a.pdf'), xml('a.xml'), pdf('b.pdf')]);

		expect(assignableFiles(drafts, firstOf(drafts).key)).toStrictEqual([]);
	});
});

describe(applyReading, () => {
	it('takes the amount of a credit note without its sign in an occasion for credit notes', () => {
		const draft = readDraft([xml('g.xml')], reading({ payable: '-50.00' }), 'creditNote');

		expect(draft.values.amount).toBe('50.00');

		const blocks = blocksOf([draft], 0, { ...CONTEXT, documentType: 'creditNote' });

		expect(blocks).not.toContainEqual({ kind: 'otherDocumentType' });
	});

	it('blocks a credit note in an occasion for invoices', () => {
		const draft = readDraft([xml('g.xml')], reading({ payable: '-50.00' }), 'invoice');

		expect(blocksOf([{ ...draft, partner: PARTNER }], 0, CONTEXT)).toContainEqual({
			kind: 'otherDocumentType',
		});
	});

	it('gives EUR when the file names no currency', () => {
		const draft = readDraft([xml('a.xml')], reading({ currency: null }));

		expect(draft.values).toMatchObject({ amount: '1234.56', currency: 'EUR' });
	});

	it('fills the values of the file and keeps what was typed', () => {
		const draft = newDraftOf([xml('a.xml')]);
		const typed = { ...draft, values: { ...draft.values, number: 'RE-9' } };
		const read = applyReading(typed, reading({ currency: 'usd', payable: '7.5' }), 'invoice');

		expect(read.values).toStrictEqual({
			amount: '7.50',
			currency: 'USD',
			date: '2027-03-12',
			dueDate: '2027-03-26',
			note: '',
			number: 'RE-9',
		});
		expect(read.fromFile).toMatchObject({ amount: '7.50', currency: 'USD', number: 'RE-1' });
	});

	it('takes no amount with more than two decimals and says so', () => {
		const draft = readDraft([xml('a.xml')], reading({ payable: '12.345' }));

		expect(draft.values.amount).toBeNull();
		expect(amountNotTaken(draft)).toBe(true);

		const taken = readDraft([xml('a.xml')]);

		expect(amountNotTaken(taken)).toBe(false);
	});

	it('keeps the values when the file could not be read', () => {
		const draft = newDraftOf([pdf('a.pdf')]);
		const read = applyReading(draft, { ok: false, reason: 'noXml' }, 'invoice');

		expect(read.values).toStrictEqual(draft.values);
		expect(read.reading).toStrictEqual({ ok: false, reason: 'noXml' });
		expect(read.fromFile).toStrictEqual({});
	});
});

describe(warningsOf, () => {
	it('warns about an amount changed against the file', () => {
		const draft = readDraft([xml('a.xml')]);
		const changed = { ...draft, partner: PARTNER, values: { ...draft.values, amount: '1000.00' } };

		expect(warningsOf(changed)).toContainEqual({
			fromFile: '1234.56',
			key: 'amount',
			kind: 'changed',
		});
	});

	it('warns about a value read from the file that the user cleared', () => {
		const draft = readDraft([xml('a.xml')]);
		const cleared = {
			...draft,
			partner: PARTNER,
			values: { ...draft.values, amount: null, date: null, number: '' },
		};

		expect(warningsOf(cleared)).toStrictEqual([
			{ fromFile: 'RE-1', key: 'number', kind: 'changed' },
			{ fromFile: '2027-03-12', key: 'date', kind: 'changed' },
			{ fromFile: '1234.56', key: 'amount', kind: 'changed' },
		]);
	});

	it('does not warn about an amount the file named but was not taken', () => {
		const draft = readDraft([xml('a.xml')], reading({ payable: '12.345' }));

		expect(warningsOf({ ...draft, partner: PARTNER })).toStrictEqual([]);
	});

	it('warns when the buyer e-mail is no address of the partner', () => {
		const draft = readDraft([xml('a.xml')]);
		const other = { ...PARTNER, address: 'info@firma.example', email: 'info@firma.example' };

		expect(warningsOf({ ...draft, partner: other })).toContainEqual({ kind: 'buyerEmail' });

		const invoiceEmail = { ...other, invoiceEmail: 'buchhaltung@firma.example' };

		expect(warningsOf({ ...draft, partner: invoiceEmail })).toStrictEqual([]);
	});

	it('warns about a number sent before', () => {
		const draft = { ...readDraft([xml('a.xml')]), partner: PARTNER };
		const at = '2027-03-01T08:00:00.000Z';

		expect(warningsOf({ ...draft, sentAt: at })).toStrictEqual([{ at, kind: 'sent' }]);
	});

	it('has no warning for the values of the file and a partner of the buyer', () => {
		expect(warningsOf(readyDraft('a', 'RE-1'))).toStrictEqual([]);
	});
});

describe(blocksOf, () => {
	it('blocks the missing required values and always a missing number', () => {
		const unread = newDraftOf([pdf('a.pdf')]);
		const draft = { ...applyReading(unread, { ok: false, reason: 'noXml' }, 'invoice') };
		const withPartner = { ...draft, partner: PARTNER };

		expect(blocksOf([withPartner], 0, { ...CONTEXT, requiredKeys: [] })).toStrictEqual([
			{ keys: ['invoice.number'], kind: 'missing' },
		]);
		expect(blocksOf([withPartner], 0, CONTEXT)).toStrictEqual([
			{
				keys: ['invoice.number', 'invoice.date', 'invoice.dueDate', 'invoice.amount'],
				kind: 'missing',
			},
		]);
	});

	it('blocks an invalid amount', () => {
		const draft = readyDraft('a', 'RE-1');
		const invalid = { ...draft, values: { ...draft.values, amount: '1.234,56' } };

		expect(blocksOf([invalid], 0, CONTEXT)).toStrictEqual([
			{ keys: ['invoice.amount'], kind: 'invalid' },
		]);
	});

	it('blocks an invoice without a partner and one for a partner it cannot go to', () => {
		const draft = readyDraft('a', 'RE-1');

		expect(blocksOf([{ ...draft, partner: null }], 0, CONTEXT)).toStrictEqual([
			{ kind: 'noPartner' },
		]);

		const suppressed = { ...draft, partner: { ...PARTNER, block: 'suppressed' as const } };

		expect(blocksOf([suppressed], 0, CONTEXT)).toStrictEqual([
			{ block: 'suppressed', kind: 'recipient' },
		]);
	});

	it('blocks both invoices of one number', () => {
		const drafts = [readyDraft('a', 'RE-1'), readyDraft('b', ' RE-1 '), readyDraft('c', 'RE-2')];

		expect(blocksOf(drafts, 0, CONTEXT)).toStrictEqual([{ kind: 'duplicateNumber' }]);
		expect(blocksOf(drafts, 1, CONTEXT)).toStrictEqual([{ kind: 'duplicateNumber' }]);
		expect(blocksOf(drafts, 2, CONTEXT)).toStrictEqual([]);
	});

	it('blocks an invoice while its file is read', () => {
		const drafts = draftsFromFiles([], [pdf('a.pdf')]);

		expect(blocksOf(drafts, 0, CONTEXT)).toStrictEqual([{ kind: 'reading' }]);
	});
});

describe(confirmationOf, () => {
	it('is null while an invoice is blocked or there is none', () => {
		const drafts = [readyDraft('a', 'RE-1'), { ...readyDraft('b', 'RE-2'), partner: null }];

		expect(confirmationOf(drafts, CONTEXT)).toBeNull();
		expect(confirmationOf([], CONTEXT)).toBeNull();
	});

	it('carries the partner, the files and the values of each invoice', () => {
		const second = {
			...readDraft([pdf('b.pdf')], reading({ number: ' RE-2 ' })),
			partner: PARTNER,
		};
		const drafts = [
			readyDraft('a', 'RE-1'),
			{ ...second, values: { ...second.values, note: ' Danke!\nBis bald ' } },
		];

		expect(confirmationOf(drafts, CONTEXT)).toStrictEqual([
			{
				attachmentIds: ['a.pdf', 'a.xml'],
				contactId: PARTNER.contactId,
				values: {
					amount: '1234.56',
					currency: 'EUR',
					date: '2027-03-12',
					dueDate: '2027-03-26',
					note: '',
					number: 'RE-1',
				},
			},
			{
				attachmentIds: ['b.pdf'],
				contactId: PARTNER.contactId,
				values: {
					amount: '1234.56',
					currency: 'EUR',
					date: '2027-03-12',
					dueDate: '2027-03-26',
					note: 'Danke!\nBis bald',
					number: 'RE-2',
				},
			},
		]);
		expect(partnerCount(drafts)).toBe(1);
	});
});

describe(withSent, () => {
	it('marks the invoices whose number went out before', () => {
		const drafts = [readyDraft('a', 'RE-1'), readyDraft('b', 'RE-2')];

		expect(numbersOf(drafts)).toStrictEqual(['RE-1', 'RE-2']);

		const at = '2027-02-01T08:00:00.000Z';
		const marked = withSent(drafts, new Map([['RE-2', at]]), new Set(['RE-1', 'RE-2']));

		expect(marked.map(({ sentAt }) => sentAt)).toStrictEqual([null, at]);
	});

	it('leaves a number the answered check did not ask about as it is', () => {
		const at = '2027-02-01T08:00:00.000Z';
		const drafts = withUncheckedNumbers(
			[readyDraft('a', 'RE-1'), readyDraft('b', 'RE-2'), readyDraft('c', 'bad\u00003')],
			new Set(['RE-1', 'RE-2']),
		);
		const answered = withSent(drafts, new Map([['RE-1', at]]), new Set(['RE-1']));

		expect(answered.map(({ numberUnchecked }) => numberUnchecked)).toStrictEqual([
			false,
			true,
			false,
		]);
		expect(answered.map(({ sentAt }) => sentAt)).toStrictEqual([at, null, null]);
		expect(answered[1]).toBe(drafts[1]);
	});

	it('asks for no number longer than the server takes', () => {
		const drafts = [readyDraft('a', 'RE-1'), readyDraft('b', 'X'.repeat(101))];

		expect(numbersOf(drafts)).toStrictEqual(['RE-1']);
	});

	it('asks for no number with a control character, which no invoice can have', () => {
		const drafts = [readyDraft('a', 'RE-1'), readyDraft('b', 'RE-\u00002')];

		expect(numbersOf(drafts)).toStrictEqual(['RE-1']);
	});
});

describe(withUncheckedNumbers, () => {
	it('marks the invoices of the numbers a failed check asked about, until a check answers', () => {
		const drafts = [readyDraft('a', 'RE-1'), readyDraft('b', 'RE-2')];
		const marked = withUncheckedNumbers(drafts, new Set(['RE-2']));

		expect(marked.map(({ numberUnchecked }) => numberUnchecked)).toStrictEqual([false, true]);
		expect(marked[0]).toBe(drafts[0]);
		expect(marked.map((draft) => warningsOf(draft))).toStrictEqual([[], [{ kind: 'unchecked' }]]);

		const checked = withSent(marked, new Map(), new Set(['RE-1', 'RE-2']));

		expect(checked.map(({ numberUnchecked }) => numberUnchecked)).toStrictEqual([false, false]);
		expect(checked[0]).toBe(drafts[0]);
	});

	it('keeps an invoice marked already as it is', () => {
		const marked = withUncheckedNumbers([readyDraft('a', 'RE-1')], new Set(['RE-1']));

		expect(withUncheckedNumbers(marked, new Set(['RE-1']))[0]).toBe(marked[0]);
	});
});

describe(focusAfterRemoval, () => {
	const drafts = [readyDraft('a', 'RE-1'), readyDraft('b', 'RE-2'), readyDraft('c', 'RE-3')];

	/**
	 * The invoices without one.
	 *
	 * @param key The removed invoice.
	 * @returns The invoices left.
	 */
	function without(key: string): InvoiceDraft[] {
		return drafts.filter((draft) => draft.key !== key);
	}

	it('leads to the invoice after the removed one, else to the one before', () => {
		expect(focusAfterRemoval(drafts, without('b.pdf'), 'b.pdf')).toBe('c.pdf');
		expect(focusAfterRemoval(drafts, without('c.pdf'), 'c.pdf')).toBe('b.pdf');
	});

	it('leads to none when no invoice is left', () => {
		expect(focusAfterRemoval(drafts.slice(0, 1), [], 'a.pdf')).toBeNull();
	});
});

describe(withUploadedFile, () => {
	it('adds a file to the run and forms the invoices anew', () => {
		const first = withUploadedFile(EMPTY_RUN, pdf('a.pdf'));
		const second = withUploadedFile(first, xml('a.xml'));

		expect(second.files.map(({ id }) => id)).toStrictEqual(['a.pdf', 'a.xml']);
		expect(second.drafts).toHaveLength(1);
		expect(second.drafts[0]?.files.xml?.id).toBe('a.xml');
	});
});

describe(withoutFiles, () => {
	it('drops removed files and the invoices left without one', () => {
		let run = EMPTY_RUN;
		for (const file of [pdf('a.pdf'), xml('a.xml'), pdf('b.pdf')])
			run = withUploadedFile(run, file);
		const left = withoutFiles(run, new Set(['a.xml', 'b.pdf']));

		expect(left.files.map(({ id }) => id)).toStrictEqual(['a.pdf']);
		expect(left.drafts.map(({ key }) => key)).toStrictEqual(['a.pdf']);
		expect(left.drafts[0]?.files.xml).toBeNull();
		expect(withoutFiles(run, new Set())).toBe(run);
	});
});

describe(requiredOf, () => {
	it('always requires the number', () => {
		expect([...requiredOf(['invoice.amount'])]).toStrictEqual(['invoice.number', 'invoice.amount']);
	});
});

describe(admitsFile, () => {
	it('admits a file that pairs or makes an invoice below the limit', () => {
		let run = EMPTY_RUN;
		for (let index = 0; index < MAX_INVOICES_PER_RUN; index += 1) {
			run = withUploadedFile(run, pdf(`${index}.pdf`));
		}

		expect(admitsFile(run, xml('3.xml'))).toBe(true);
		expect(admitsFile(run, pdf('extra.pdf'))).toBe(false);
		expect(admitsFile(EMPTY_RUN, pdf('extra.pdf'))).toBe(true);
	});
});

describe(updateDraft, () => {
	it('changes one invoice and keeps the run when nothing changed', () => {
		const run = withUploadedFile(withUploadedFile(EMPTY_RUN, pdf('a.pdf')), pdf('b.pdf'));
		const changed = updateDraft(run, 'b.pdf', (draft) => ({ ...draft, partner: PARTNER }));

		expect(changed.drafts.map(({ partner }) => partner)).toStrictEqual([null, PARTNER]);
		expect(updateDraft(run, 'b.pdf', (draft) => draft)).toBe(run);
		expect(updateDraft(run, 'gone.pdf', () => readyDraft('c', 'RE-3'))).toBe(run);
	});
});

describe(buyerOf, () => {
	it('gives the buyer of a read file within the bounds of the suggestion', () => {
		const read = readDraft([xml('a.xml')]);

		expect(buyerOf(read)).toStrictEqual({
			email: 'Buchhaltung@Firma.example',
			id: 'K-1',
			name: 'Firma Beispiel',
		});

		const long = readDraft([xml('a.xml')], reading({ buyerEmail: `${'x'.repeat(320)}@a.example` }));

		expect(buyerOf(long)?.email).toBeNull();

		const unread = readDraft([xml('a.xml')], { ok: false, reason: 'noXml' });

		expect(buyerOf(unread)).toBeNull();

		const pending = newDraftOf([pdf('a.pdf')]);

		expect(buyerOf(pending)).toBeNull();
	});
});

describe(shownValues, () => {
	it('leaves out the values the preview cannot show', () => {
		const values = {
			amount: '12,3,4',
			currency: 'EURO',
			date: '2027-02-30',
			dueDate: '2027-03-26',
			note: 'Danke',
			number: ' RE-1 ',
		};

		expect(shownValues(values)).toStrictEqual({
			amount: null,
			currency: null,
			date: null,
			dueDate: '2027-03-26',
			note: 'Danke',
			number: 'RE-1',
		});
		expect(shownValues({ ...values, amount: '12.30', currency: 'USD' })).toMatchObject({
			amount: '12.30',
			currency: 'USD',
		});
	});
});

describe(parseAmountInput, () => {
	it('reads an amount with a comma or a point and up to two decimals', () => {
		expect(parseAmountInput('1234,5')).toBe('1234.50');
		expect(parseAmountInput(' 1234.56 ')).toBe('1234.56');
		expect(parseAmountInput('007')).toBe('7.00');
	});

	it('reads no amount with thousands separators, more decimals or zero', () => {
		expect(parseAmountInput('1.234,56')).toBeNull();
		expect(parseAmountInput('12,345')).toBeNull();
		expect(parseAmountInput('0')).toBeNull();
		expect(parseAmountInput('')).toBeNull();
	});
});

describe(formatAmountInput, () => {
	it('writes the amount with the decimal mark of the language', () => {
		expect(formatAmountInput('1234.56', 'de')).toBe('1234,56');
		expect(formatAmountInput('1234.56', 'en')).toBe('1234.56');
	});
});
