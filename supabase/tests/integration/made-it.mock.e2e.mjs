import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
// "I made it" button in the web build, with Supabase replaced by canned responses.
// Build with EXPO_PUBLIC_SUPABASE_URL=https://fake.supabase.co, then:
//   node supabase/tests/integration/made-it.mock.e2e.mjs /tmp/web [screenshot dir]
const WEB=process.argv[2] ?? '/tmp/web', OUT=process.argv[3] ?? '/tmp';
const ME='c0000000-0000-4000-8000-000000000001', R1='a0000000-0000-4000-8000-000000000001', R2='a0000000-0000-4000-8000-000000000002';
const mk=(id,owner,title)=>({ id, title, description:'Crispy-skinned thighs in a bright pan sauce. Weeknight fast.', visibility:'friends', source_url:null,
 prep_minutes:10, cook_minutes:25, total_minutes:35, servings:'4', materials:null, instructions:'Pat dry.\nSear.', notes:null, nutrition:null, owner_id:owner,
 profiles:{display_name: owner===ME?'Celeste':'Test 1'}, recipe_ingredients:[{position:0,section:null,quantity:'1',unit:'lb',name:'chicken',note:null}], recipe_images:[] });
let made=false; const patches=[]; let fail=false;
const server=http.createServer((req,res)=>{let p=path.join(WEB,decodeURIComponent(req.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory()){const h=p.replace(/\/$/,'')+'.html';p=fs.existsSync(h)?h:path.join(WEB,'index.html');}
 res.setHeader('content-type',{'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.png':'image/png'}[path.extname(p)]??'application/octet-stream');fs.createReadStream(p).pipe(res);});
await new Promise(r=>server.listen(8124,r));
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=`${b64({alg:'HS256'})}.${b64({sub:ME,exp:4102444800,role:'authenticated'})}.sig`;
const session={access_token:jwt,refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:4102444800,user:{id:ME,email:'c@example.com',user_metadata:{display_name:'Celeste'},aud:'authenticated',role:'authenticated'}};
async function api(route){const req=route.request();const url=new URL(req.url());const q=url.searchParams;const p=url.pathname;const one=(req.headers()['accept']??'').includes('vnd.pgrst.object');
 const send=(b,s=200)=>route.fulfill({status:s,contentType:'application/json',headers:{'content-range':'0-0/1'},body:JSON.stringify(b)});const rows=a=>send(one?a[0]??null:a);
 if(p.startsWith('/auth/v1/user'))return send(session.user);
 if(p==='/rest/v1/profiles')return rows([{id:ME,username:'celeste',display_name:'Celeste',bio:null,created_at:'2026-12-01T00:00:00Z',default_visibility:'friends'}]);
 if(p==='/rest/v1/recipes'){const id=q.get('id')?.slice(3);return rows(id===R1?[mk(R1,ME,'Lemon Garlic Chicken')]:id===R2?[mk(R2,'c0000000-0000-4000-8000-000000000002','Pancakes')]:[]);}
 if(p==='/rest/v1/recipe_metadata'){
   if(req.method()==='PATCH'){const b=JSON.parse(req.postData());patches.push({b,q:url.search});if(fail)return send({message:'nope'},400);if('made_it' in b)made=b.made_it;return send(null,204);}
   if(q.get('recipe_id')===`eq.${R1}`){if(!(q.get('select')??'').includes('made_it'))return send({message:'missing made_it'},400);return rows([{is_favorite:false,made_it:made,from_kitchen_of:null,recipe_tags:[]}]);}
   if(q.get('recipe_id'))return rows([]);
   return rows([]);}
 return rows([]);}
const browser=await chromium.launch(); const res=[]; const check=(n,ok,x='')=>res.push(`${ok?'PASS':'FAIL'} ${n} ${ok?'':x}`);
const ctx=await browser.newContext({viewport:{width:1280,height:860},deviceScaleFactor:2});await ctx.route('https://fake.supabase.co/**',api);
await ctx.addInitScript(s=>localStorage.setItem('sb-fake-auth-token',JSON.stringify(s)),session);
const page=await ctx.newPage(); page.on('pageerror',e=>res.push('PAGEERROR '+e.message));
await page.goto(`http://localhost:8124/recipe/${R1}`);
await page.getByText('I made it',{exact:true}).waitFor();
check('unmade shows "I made it"',true);
await page.screenshot({path:`${OUT}/built-not-made.png`,clip:{x:0,y:0,width:1280,height:420}});
await page.getByText('I made it',{exact:true}).click();
await page.getByText('Made it',{exact:true}).waitFor();
await page.waitForTimeout(300);
check('PATCH sets made_it true on my row', patches.at(-1)?.b.made_it===true && patches.at(-1).q.includes(`user_id=eq.${ME}`) && patches.at(-1).q.includes(`recipe_id=eq.${R1}`), JSON.stringify(patches));
await page.mouse.move(0,0);
await page.screenshot({path:`${OUT}/built-made.png`,clip:{x:0,y:0,width:1280,height:420}});
await page.reload(); await page.getByText('Made it',{exact:true}).waitFor(); check('stays made after reload',true);
await page.getByText('Made it',{exact:true}).click(); await page.getByText('I made it',{exact:true}).waitFor();
check('second tap undoes it', patches.at(-1)?.b.made_it===false);
fail=true; await page.getByText('I made it',{exact:true}).click(); await page.waitForTimeout(800);
check('failed save reverts the button', await page.getByText('I made it',{exact:true}).isVisible());
fail=false;
await page.goto(`http://localhost:8124/recipe/${R2}`); await page.getByText('Pancakes').first().waitFor(); await page.waitForTimeout(500);
check("no button on someone else's recipe", (await page.getByText(/made it/i).count())===0);
console.log(res.join('\n')); await browser.close(); server.close();
