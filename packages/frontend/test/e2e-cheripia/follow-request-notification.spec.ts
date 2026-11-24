/*
 * SPDX-FileCopyrightText: syuilo and misskey-project, cheripia team
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from '../e2e/fixtures.js';
import { api } from '../e2e/shared.js';
import {
	BASE_URL, closeUserSetupDialog, registerUser, resetState, signIn,
} from '../e2e/utils.js';
import type { RegisteredUser } from '../e2e/utils.js';

interface NotificationItem {
	type: string;
	user?: { id: string };
}

async function getNotifications(user: RegisteredUser): Promise<NotificationItem[]> {
	return await api(BASE_URL, 'i/notifications', { limit: 20, i: user.token }) as NotificationItem[];
}

async function waitForNotification(user: RegisteredUser, type: string, notifierId: string): Promise<void> {
	await expect.poll(async () => {
		const notifications = await getNotifications(user);
		return notifications.some(notification => notification.type === type && notification.user?.id === notifierId);
	}, { timeout: 15_000 }).toBe(true);
}

test.describe('Follow request notification', () => {
	test.beforeEach(async () => {
		await resetState();
		await registerUser('admin', 'pass', true);
	});

	test('accepted follow request notification does not reappear after reload', async ({ page }) => {
		const receiver = await registerUser('receiver', 'pass');
		const other = await registerUser('other', 'pass');
		const follower = await registerUser('follower', 'pass');

		// #34: 同じフォロワーが別ユーザー宛てにも保留中リクエストを持つ状態で再現させる
		await api(BASE_URL, 'i/update', { isLocked: true, i: receiver.token });
		await api(BASE_URL, 'i/update', { isLocked: true, i: other.token });
		await api(BASE_URL, 'following/create', { userId: receiver.id, i: follower.token });
		await api(BASE_URL, 'following/create', { userId: other.id, i: follower.token });

		// 通知の生成は非同期なので受信者に届くまで待つ
		await waitForNotification(receiver, 'receiveFollowRequest', follower.id);

		await signIn(page, 'receiver', 'pass');
		await closeUserSetupDialog(page);

		const notificationsPath = /\/api\/i\/notifications(-grouped)?$/;
		const initialNotificationsResponse = page.waitForResponse(response => {
			return notificationsPath.test(new URL(response.url()).pathname) && response.request().method() === 'POST';
		}, { timeout: 30_000 });
		await page.locator('a[href="/my/notifications"]').first().click();
		await initialNotificationsResponse;

		// 通知ウィジェット側ではなく通知ページ本文の許可ボタンを対象にする
		const notificationsPage = page.getByTestId('notifications-page');
		const acceptButton = notificationsPage.getByTestId('notification-accept-follow-request');
		await expect(acceptButton).toBeVisible();

		const acceptResponse = page.waitForResponse(response => {
			return response.url().endsWith('/api/following/requests/accept') && response.request().method() === 'POST';
		});
		await acceptButton.click();
		expect((await acceptResponse).ok()).toBe(true);

		// 承認で生成される follow 通知の反映を待ち、リロード後の0件判定による偽陽性を防ぐ
		await waitForNotification(receiver, 'follow', follower.id);

		const pendingForOther = await api(BASE_URL, 'following/requests/list', { limit: 100, i: other.token }) as { follower: { id: string } }[];
		expect(pendingForOther.some(request => request.follower.id === follower.id)).toBe(true);

		for (const endpoint of ['i/notifications', 'i/notifications-grouped'] as const) {
			const notifications = await api(BASE_URL, endpoint, { limit: 20, i: receiver.token }) as NotificationItem[];
			expect(notifications.filter(notification => notification.type === 'receiveFollowRequest' && notification.user?.id === follower.id)).toHaveLength(0);
		}

		const notificationsResponse = page.waitForResponse(response => {
			return notificationsPath.test(new URL(response.url()).pathname) && response.request().method() === 'POST';
		}, { timeout: 30_000 });
		await page.reload();
		const notificationsAfterReload = await (await notificationsResponse).json() as NotificationItem[];

		expect(notificationsAfterReload.filter(notification => notification.type === 'receiveFollowRequest' && notification.user?.id === follower.id)).toHaveLength(0);

		await expect(notificationsPage.getByTestId('notification-item')).toHaveCount(notificationsAfterReload.length);
		await expect(notificationsPage.getByTestId('notification-accept-follow-request')).toHaveCount(0);
	});
});
