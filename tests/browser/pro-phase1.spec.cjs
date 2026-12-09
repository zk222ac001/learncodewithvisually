const {test, expect} = require('@playwright/test');
test('preview navigation and fictional account checkout never contact external providers', async ({page}) => {
  const external = [];
  await page.route('**/*', route => {
    if (!route.request().url().startsWith('http://127.0.0.1:4173/')) {
      external.push(route.request().url()); return route.abort();
    }
    return route.continue();
  });
  await page.goto('/pro-preview/pro.html');
  await page.getByRole('link',{name:'Explore proposed plans'}).click();
  await page.getByRole('link',{name:'Preview monthly plan'}).click();
  await expect(page.getByText('Pro monthly · €9.99/month')).toBeVisible();
  await expect(page.getByRole('button',{name:'Simulate checkout'})).toBeDisabled();
  await page.getByRole('button',{name:'Preview registration / sign-in'}).click();
  await page.getByRole('button',{name:'Simulate checkout'}).click();
  await expect(page.getByRole('status')).toContainText('No payment, Stripe request or entitlement');
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('button',{name:'Simulate checkout'})).toBeDisabled();
  await page.getByRole('link',{name:'Catalogue',exact:true}).click();
  await page.getByRole('link',{name:'Preview product'}).first().click();
  await expect(page.getByText('Advanced C Memory Workbook · €9.99')).toBeVisible();
  await page.goto('/pro-preview/account.html?plan=constructor&checkout=returned');
  await page.getByRole('button',{name:'Preview registration / sign-in'}).click();
  await expect(page.getByRole('button',{name:'Simulate checkout'})).toBeDisabled();
  expect(external).toEqual([]);
});
test('preview remains usable on a narrow phone and free lab still opens',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  await page.goto('/pro-preview/pro.html');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('link',{name:'Try the existing free 3D memory lab'}).click();
  await expect(page.getByRole('heading',{name:'3D Memory & References Lab'})).toBeVisible();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.locator('#step-count')).toContainText('1');
});
