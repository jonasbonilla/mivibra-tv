import sys,asyncio,json
from playwright.async_api import async_playwright
# uso: rend.py script.js  (el script define una lista window.JOBS=[{n,w,h,f}])
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':1400,'height':900})
        pg.on('pageerror',lambda e:print('ERR',str(e)[:400])); pg.on('console',lambda m:print('LOG',m.text[:300]) if m.type in('error','warning','log') else None)
        await pg.goto('http://localhost:8099/proto/pagina2.html'); await pg.wait_for_function('window.ready',timeout=60000)
        await pg.add_script_tag(content=open(sys.argv[1]).read())
        names=sys.argv[2:] or await pg.evaluate('Object.keys(JOBS)')
        for n in names:
            try:
                r=await pg.evaluate('async n=>{const i=await JOBS[n]();const c=window._r.domElement;return [i,c.toDataURL("image/"+(window.PNG&&PNG[n]?"png":"jpeg"),.9)]}',n)
                import base64; ext='png' if 'image/png' in r[1][:30] else 'jpg'; open(f'/tmp/p_{n}.{ext}','wb').write(base64.b64decode(r[1].split(',')[1])); print(n,r[0])
            except Exception as e: print(n,'FALLA',str(e)[:500])
        await b.close()
asyncio.run(main())
