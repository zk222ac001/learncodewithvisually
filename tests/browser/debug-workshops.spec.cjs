const {test,expect}=require('@playwright/test');
test.use({javaScriptEnabled:false,viewport:{width:375,height:812}});
test('new free workshops remain readable and linked on mobile without JavaScript',async({page})=>{
  await page.goto('/');
  for(const [name,title] of [['C memory debugging workshop','Debug C Memory Leaks and Dangling Pointers Visually'],['Python boundary testing workshop','Python Boundary Value Testing: A Worked Unit Test Workshop']]){
    await page.getByRole('link',{name,exact:true}).click();
    await expect(page.getByRole('heading',{level:1})).toHaveText(title);
    await expect(page.locator('pre code')).toBeVisible();
    await expect(page.locator('table')).toBeVisible();
    await page.locator('summary').click();
    await expect(page.locator('details')).toHaveAttribute('open','');
    // A wide table or code sample may scroll locally, not the whole page.
    expect(await page.locator('body').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(375);
    await page.goto('/');
  }
});
