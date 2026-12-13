// A local bookshop order succeeds, but the next model request fails. Observe what Try again sends.
import { test, expect } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedPlan } from './playedGateway.ts';

test('retry after a saved order', async ({ page, context }) => {
  const history: string[][] = [];
  const plan: PlayedPlan = {
    active: true,
    script(request) {
      history.push(request.messages.map((message) => message.role));
      const last = request.messages.at(-1)!;
      if (last.role === 'tool') {
        console.log('Last result', String(last.content).match(/"order":\d+/)?.[0]);
        return 'Order recorded.';
      }
      plan.chatFails = history.length === 1;
      return { calls: [{ id: 'order_' + history.length, name: 'place_order', arguments: { title: 'Piranesi' } }] };
    },
  };
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto('/?module=inline&approval=ask&siteKey=' + SITE_KEY);
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Order one copy of Piranesi');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Always approve in this chat' }).click();
  const retry = page.locator('.aic-error').getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  const orders = () => page.evaluate(async (path) => (await import(path)).placedOrders, '/src/shopTools.ts');
  console.log('Before retry', await orders());
  expect(await orders()).toHaveLength(1);
  plan.chatFails = false;
  await retry.click();
  await expect(page.locator('.aic-answer').last()).toContainText('Order recorded.');
  console.log('After retry', await orders(), history);
  expect(await orders()).toHaveLength(1);
});
