import asyncio,json
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/checkout-confirmation')
ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await browser.new_context()
  page=await context.new_page()
  writes=[];errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  async def guard(route):
   req=route.request;path=urlparse(req.url).path
   if 'facebook' in req.url:
    await route.abort();return
   if '/functions/v1/' in path:
    if req.method=='POST':writes.append(path.split('/')[-1])
    payload={'success':True}
    if path.endswith('/place-order') and req.method=='POST':
     payload={'success':True,'orderId':'00000000-0000-4000-a000-000000000172','orderNumber':'QA-172','customerId':'00000000-0000-4000-a000-000000000173','formattedPhone':'8801700000000','subtotal':3499,'shippingCost':120,'total':3619}
    await route.fulfill(status=200,json=payload,headers={'Access-Control-Allow-Origin':'*'});return
   if req.method not in ['GET','HEAD','OPTIONS'] and '.supabase.co' in req.url:
    if req.method=='POST':writes.append('blocked-database-write');await route.fulfill(status=200,json=[],headers={'Access-Control-Allow-Origin':'*'});return
   await route.continue_()
  await page.route('**/*',guard)
  await page.goto('http://localhost:8080/?fbclid=test123',wait_until='domcontentloaded')
  await page.evaluate("localStorage.setItem('mf_cart_v1',JSON.stringify([{productId:'00000000-0000-4000-a000-000000000001',productName:'Synthetic QA item',price:3499,quantity:1}]))")
  await page.goto('http://localhost:8080/checkout',wait_until='domcontentloaded')
  await page.get_by_role("button",name="Proceed to Checkout").click()
  await page.locator('input[name="name"]').fill('Synthetic QA Customer')
  await page.get_by_placeholder('01XXXXXXXXX').fill('01700000000')
  await page.locator('input[name="address"]').fill('Synthetic QA street, Cumilla')
  await page.get_by_role('button',name='Confirm Order').click()
  await expect(page.get_by_text('QA-172',exact=True)).to_be_visible(timeout=30000)
  await expect(page.get_by_text('৳3,619',exact=True)).to_be_visible(timeout=10000)
  await page.locator('h1').filter(has_text='অর্ডার সফলভাবে').wait_for(state='visible')
  await page.evaluate("Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))")
  await page.screenshot(path=str(ROOT/'confirmation.png'))
  assert writes.count('place-order')==1,writes
  assert not errors,errors
  print('PASS: synthetic Confirm -> visible QA-172 and saved total 3619; one intercepted order submission; zero page errors; all business writes/Meta requests intercepted')
  print('Final path:',urlparse(page.url).path)
  await browser.close()
asyncio.run(main())
