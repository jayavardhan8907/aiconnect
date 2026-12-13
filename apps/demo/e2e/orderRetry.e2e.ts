// The demo bookshop keeps orders in memory. Fail the answer after the order and inspect both the
// request on retry and the orders the shop actually received.
import { expect, test } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedPlan, PlayedRequest } from './playedGateway.ts';

for (const module of ['inline', 'search']) {
  test(`${module}: retrying an answer twice keeps the first order and offers no more tools`, async ({
    page, context,
  }) => {
    const requests: PlayedRequest[] = [];
    const plan: PlayedPlan = {
      active: true,
      script(request) {
        requests.push(request);
        if (request.messages.at(-1)?.content === 'What else?') {
          return 'More books.';
        }
        if (request.messages.at(-1)?.role === 'tool') {
          return 'Order recorded.';
        }
        plan.chatFails = requests.length === 1;
        return { calls: [{ id: 'order_' + requests.length, name: 'place_order', arguments: { title: 'Piranesi' } }] };
      },
    };
    await playGateway(context, plan);
    await signedIn(page);
    await page.goto(`/?module=${module}&approval=ask&siteKey=${SITE_KEY}`);
    const field = page.locator(module === 'search' ? '.aic-search-input' : '.aic-field-input');
    await field.fill('Order one Piranesi');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Always approve in this chat' }).click();
    const retry = page.locator('.aic-error').getByRole('button', { name: 'Try again' });
    const orders = () => page.evaluate(async (path) => (await import(path)).placedOrders, '/src/shopTools.ts');
    await expect(retry).toBeVisible();
    expect(await orders()).toHaveLength(1);

    // The first retry fails too. A second click must still pick up the completed exchange.
    const failed = page.waitForResponse((response) => response.status() === 500);
    await retry.click();
    await failed;
    await expect(retry).toBeVisible();
    plan.chatFails = false;
    await retry.click();
    await expect(page.getByText('Order recorded.', { exact: true })).toBeVisible();
    expect(await orders()).toHaveLength(1);
    expect(requests).toHaveLength(2);
    expect(requests[1]).not.toHaveProperty('tools');
    expect(requests[1].messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(requests[1].messages.at(-1)?.content).toContain('"order":1');

    if (module === 'inline') {
      await field.fill('What else?');
      await page.keyboard.press('Enter');
      await expect(page.getByText('More books.', { exact: true })).toBeVisible();
      expect(requests[2]).toHaveProperty('tools');
      expect(requests[2].messages.filter((message) => message.role === 'tool')).toHaveLength(1);
    }
  });
}
