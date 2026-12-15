import { describe, expect, it } from 'vite-plus/test';

import { createEnterGate } from './tag-enter-gate';

/**
 * A gate whose additions are recorded.
 *
 * @returns The gate and what it added, in order.
 */
function recordingGate(): { added: string[]; gate: ReturnType<typeof createEnterGate> } {
	const added: string[] = [];
	const gate = createEnterGate((text) => {
		added.push(text);
	});
	return { added, gate };
}

/** Lets the microtasks queued so far run. */
async function afterTheEvent(): Promise<void> {
	await Promise.resolve();
}

describe(createEnterGate, () => {
	it('adds the typed text when Enter picks nothing', async () => {
		const { added, gate } = recordingGate();
		gate.enter('Presse');
		await afterTheEvent();

		expect(added).toStrictEqual(['Presse']);
	});

	it('adds only the picked suggestion when the pick comes before the key handler', async () => {
		const { added, gate } = recordingGate();
		gate.pick('Presse');
		gate.enter('pre');
		await afterTheEvent();

		expect(added).toStrictEqual(['Presse']);
	});

	it('adds only the picked suggestion when the pick comes after the key handler', async () => {
		const { added, gate } = recordingGate();
		gate.enter('pre');
		gate.pick('Presse');
		await afterTheEvent();

		expect(added).toStrictEqual(['Presse']);
	});

	it('adds a suggestion picked without Enter, with the mouse, once', async () => {
		const { added, gate } = recordingGate();
		gate.pick('Presse');
		await afterTheEvent();

		expect(added).toStrictEqual(['Presse']);
	});

	it('forgets a pick after the event: the next Enter adds the typed text', async () => {
		const { added, gate } = recordingGate();
		gate.pick('Presse');
		await afterTheEvent();
		gate.enter('Sponsor');
		await afterTheEvent();

		expect(added).toStrictEqual(['Presse', 'Sponsor']);
	});
});
