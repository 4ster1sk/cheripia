/*
 * SPDX-FileCopyrightText: syuilo and misskey-project, cheripia team
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, test, beforeAll, afterAll } from 'vitest';
import * as Misskey from 'misskey-js';
import { assertNotificationReceived, createAccount, type LoginUser, sleep } from './utils.js';

describe('Notification', () => {
	let alice: LoginUser;

	beforeAll(async () => {
		alice = await createAccount('a.test');
	});

	describe('Note Antenna Notification', () => {
		let aliceAntenna: Misskey.entities.Antenna;

		test('Get notification when antenna matches', async () => {
			const text = 'My name is Alice';
			aliceAntenna = await alice.client.request('antennas/create', {
				name: 'Alice\'s Egosurfing Antenna',
				src: 'all',
				keywords: [['Alice']],
				excludeKeywords: [],
				users: [],
				caseSensitive: false,
				localOnly: false,
				withReplies: true,
				withFile: false,
				notify: true,
			});
			await sleep();
			await assertNotificationReceived(
				'a.test', alice,
				async () =>	await alice.client.request('notes/create', { text }),
				notification => notification.type === 'note' && notification.note.userId === alice.id && notification.note.text === text,
				true,
			);
		});

		afterAll(async () => {
			await alice.client.request('antennas/delete', { antennaId: aliceAntenna.id });
		});
	});
});
