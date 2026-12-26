import test,{afterEach} from "node:test";
import assert from "node:assert/strict";
import {NextRequest} from "next/server";
import {seal} from "../lib/server/seal";
import type {StoredSession} from "../lib/server/session";

const realFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=realFetch;});
process.env.SILICON_INTERFACES_BACKEND_URL="https://interfaces.test";
process.env.SILICON_ACCOUNTS_BACKEND_URL="https://accounts.test";
process.env.SILICON_DEVELOPERS_URL="https://developers.example";
function request(path:string,method="GET",body?:BodyInit,extra:Record<string,string>={}) {
  const session:StoredSession={v:1,at:"author-access",rt:crypto.randomUUID(),ae:Date.now()+120000,re:Date.now()+86400000,sub:"author"};
  return new NextRequest(`https://developers.example/api/interfaces/${path}`,{method,body,headers:{cookie:`__Host-sa_dev_session=${seal(session,"sa_dev_session")}`,origin:"https://developers.example","content-type":"application/octet-stream",...extra}});
}
test("Interfaces image uploads stream to the API with a server-held token",async()=>{
  const bytes=new Uint8Array(2*1024*1024).fill(11);
  globalThis.fetch=(async(input,init)=>{assert.equal(String(input),"https://interfaces.test/v1/interfaces/potato/uploads?category=image");assert.equal(new Headers(init?.headers).get("authorization"),"Bearer author-access");assert.equal(new Headers(init?.headers).get("x-filename"),"image.png");assert.ok(init?.body instanceof ReadableStream);assert.deepEqual(new Uint8Array(await new Response(init.body).arrayBuffer()),bytes);return Response.json({upload:{id:"x"}});}) as typeof fetch;
  const {POST}=await import("../app/api/interfaces/[...path]/route");
  const response=await POST(request("interfaces/potato/uploads?category=image","POST",bytes,{"x-filename":"image.png","idempotency-key":"test"}));
  assert.equal(response.status,200);assert.equal(response.headers.get("set-cookie"),null);
});
test("Interfaces refuses oversized uploads and cross-origin changes before calling the API",async()=>{
  let calls=0;globalThis.fetch=(async()=>{calls++;return Response.json({});}) as typeof fetch;
  const {POST}=await import("../app/api/interfaces/[...path]/route");
  const oversized=await POST(request("interfaces/potato/uploads?category=image","POST",new Uint8Array(1),{"content-length":String(10*1024*1024+1)}));
  assert.equal(oversized.status,413);
  const crossOrigin=await POST(request("interfaces/potato/publish","POST","{}",{origin:"https://elsewhere.example"}));
  assert.equal(crossOrigin.status,403);assert.equal(calls,0);
});
test("Interfaces is told who the visitor is only by this server, with the shared secret",async()=>{
  const {POST}=await import("../app/api/interfaces/[...path]/route");
  const token="made-up-interfaces-token-for-this-test-0001";
  const forged={"x-interfaces-visitor":"198.51.100.1","x-interfaces-site-token":"made-up-token-a-browser-sent-000000001"};
  const seen:Array<{host:string;visitor:string|null;token:string|null}>=[];
  globalThis.fetch=(async(input,init)=>{const headers=new Headers(init?.headers);seen.push({host:new URL(String(input)).host,visitor:headers.get("x-interfaces-visitor"),token:headers.get("x-interfaces-site-token")});assert.equal(init?.redirect,"manual");return Response.json({});}) as typeof fetch;
  const send=async(forwarded:string,setting?:string)=>{
    if(setting===undefined)delete process.env.INTERFACES_SITE_TOKEN;else process.env.INTERFACES_SITE_TOKEN=setting;
    try{const response=await POST(request("interfaces/potato/publish","POST","{}",{...forged,"x-forwarded-for":forwarded}));assert.equal(response.status,200);assert.ok(![...response.headers.values()].some(value=>value.includes(token)));return seen.pop();}
    finally{delete process.env.INTERFACES_SITE_TOKEN;}
  };
  const host="interfaces.test",nobody={host,visitor:null,token:null};
  // The right-most address is the one this site's own host added; the ones before it came from the browser.
  assert.deepEqual(await send("198.51.100.1, 203.0.113.9",token),{host,visitor:"203.0.113.9",token});
  assert.deepEqual(await send("2001:db8::9",token),{host,visitor:"2001:db8::9",token});
  assert.deepEqual(await send("unknown",token),nobody);
  assert.deepEqual(await send("203.0.113.9:4711",token),nobody);
  assert.deepEqual(await send("203.0.113.9"),nobody);
  assert.deepEqual(await send("203.0.113.9","too-short"),nobody);
});
test("the Interfaces secret is never sent to Accounts",async()=>{
  const {GET}=await import("../app/api/interfaces/[...path]/route");
  process.env.INTERFACES_SITE_TOKEN="made-up-interfaces-token-for-this-test-0001";
  const hosts:string[]=[];
  try{
    globalThis.fetch=(async(input,init)=>{const {host}=new URL(String(input));hosts.push(host);const secret=new Headers(init?.headers).get("x-interfaces-site-token");if(host==="interfaces.test"){assert.ok(secret);return Response.json({},{status:401});}assert.equal(secret,null);return Response.json({});}) as typeof fetch;
    await GET(request("interfaces/potato","GET",undefined,{"x-forwarded-for":"203.0.113.9"}));
  }finally{delete process.env.INTERFACES_SITE_TOKEN;}
  assert.ok(hosts.includes("interfaces.test")&&hosts.includes("accounts.test"),"both were called");
});
