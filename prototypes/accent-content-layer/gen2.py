import json, gen
from gen import L, D, ic, ICON, page, scroll, tabbar, topbar, daychips, timeline
ICON.update({
 'yen':'<path d="M7 4l5 7 5-7M12 11v9M8 13h8M8 16h8"/>',
 'food':'<path d="M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M16 3c-2 0-3 2-3 5s1 4 3 4v9"/>',
 'bag':'<path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
 'bed':'<path d="M3 18V8M3 14h18v4M21 14v-3a3 3 0 00-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>',
 'search':'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>',
 'chev':'<path d="M9 5l7 7-7 7"/>',
 'link':'<path d="M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1"/><path d="M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1"/>',
 'bell':'<path d="M6 16V11a6 6 0 0112 0v5l2 2H4l2-2z"/><path d="M10 20a2 2 0 004 0"/>',
 'gear':'<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
 'lock':'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
})
def plainbar(t,title,actions=('plus',),back=False):
    b=f'<button aria-label="返回" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic("back",t["fg"])}</button>' if back else '<div style="width:44px"></div>'
    acts=''.join(f'<button aria-label="{a}" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic(a,t["fg"])}</button>' for a in actions)
    return f'<header style="position:absolute;top:0;left:0;right:0;height:96px;padding:44px 8px 0;box-sizing:border-box;display:flex;align-items:center;background:{t["glass"]};backdrop-filter:blur(20px);z-index:2">{b}<div style="flex:1;text-align:center;font-weight:600;font-size:17px">{title}</div>{acts}</header>'
def heroblock(t,eyebrow,title,sub,inner='',eyeicon='pin'):
    return f'''<section style="margin:8px 16px 0;border-radius:24px;padding:20px;background:linear-gradient(160deg,{t['accBg']} 0%,{t['sub']} 100%);position:relative;overflow:hidden">
<svg width="160" height="160" viewBox="0 0 160 160" aria-hidden="true" style="position:absolute;right:-30px;top:-30px;opacity:.5"><circle cx="80" cy="80" r="70" fill="none" stroke="{t['acc']}"/><circle cx="80" cy="80" r="46" fill="none" stroke="{t['acc']}"/><circle cx="80" cy="80" r="22" fill="{t['acc']}" opacity=".25"/></svg>
<div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:{t['accTxt']};position:relative">{ic(eyeicon,t['accTxt'],16)}{eyebrow}</div>
<h1 style="margin:8px 0 4px;font-size:26px;font-weight:700;position:relative">{title}</h1>
<div style="font-size:14px;color:{t['mut']};position:relative">{sub}</div>{inner}</section>'''
def stat(t,label,val,solid=False):
    bg=t['fill'] if solid else t['surf']; c=t['onFill'] if solid else t['fg']
    return f'<div style="flex:1;border-radius:14px;background:{bg};color:{c};padding:10px 12px"><div style="font-size:11px;{"opacity:.85" if solid else "color:"+t["mut"]}">{label}</div><div style="font-size:19px;font-weight:700">{val}</div></div>'
def row(t,icon,title,meta,right='',circle=True):
    ib=f'<div style="width:40px;height:40px;border-radius:20px;background:{t["sub"]};display:grid;place-items:center;flex:none">{ic(icon,t["acc"],20)}</div>' if circle else ''
    return f'<a href="#" style="display:flex;gap:12px;align-items:center;padding:12px 16px;text-decoration:none;color:{t["fg"]};border-bottom:1px solid {t["line"]}">{ib}<div style="flex:1;min-width:0"><div style="font-size:16px;font-weight:600">{title}</div><div style="font-size:13px;color:{t["mut"]};margin-top:2px">{meta}</div></div>{right}{ic("chev",t["mut"],16)}</a>'
def group(t,label,rows):
    return f'<section style="margin:20px 16px 0"><div style="font-size:13px;font-weight:600;color:{t["mut"]};margin:0 4px 8px">{label}</div><div style="background:{t["surf"]};border-radius:18px;overflow:hidden">{rows}</div></section>'

def trips(t):
    inner=heroblock(t,'下一趟 · 沖繩','2026 沖繩自駕五日遊','7/1（三）– 7/5（日）· 4 位旅伴',f'<div style="display:flex;gap:8px;margin-top:16px;position:relative">{stat(t,"停留點","18")}{stat(t,"旅伴","4 人")}{stat(t,"出發倒數","12 天",True)}</div>')
    inner+=group(t,'其他行程',row(t,'pin','首爾美食三日','首爾 · 9/12 – 9/14')+row(t,'pin','京都賞楓','京都 · 11/20 – 11/24')+row(t,'pin','2025 北海道','已結束 · 2025/2/3 – 2/8'))
    return plainbar(t,'行程')+scroll(t,inner)+tabbar(t,0)
def expense(t):
    inner=heroblock(t,'沖繩自駕五日遊 · 分帳','你應收 ¥3,250','4 人 · 共 23 筆 · 總支出 ¥42,300',f'<div style="display:flex;gap:8px;margin-top:16px;position:relative">{stat(t,"我付了","¥14,100")}{stat(t,"我的份","¥10,850")}</div><a href="#" style="position:relative;margin-top:12px;display:flex;align-items:center;justify-content:center;gap:6px;height:48px;border-radius:24px;background:{t["fill"]};color:{t["onFill"]};text-decoration:none;font-weight:700">{ic("plus",t["onFill"],18)}新增支出</a>',eyeicon='yen')
    inner+=group(t,'7/1（三）',row(t,'food','牧志市場海鮮','小明付 · 4 人均分',f'<span style="font-weight:700;font-size:15px">¥8,400</span>')+row(t,'car','租車 3 天','我付 · 4 人均分',f'<span style="font-weight:700;font-size:15px">¥24,000</span>')+row(t,'bag','國際通伴手禮','阿華付 · 只有阿華',f'<span style="font-weight:700;font-size:15px">¥2,600</span>'))
    return plainbar(t,'分帳',('more',))+scroll(t,inner)+tabbar(t,2)
def fav(t):
    chips=''.join(f'<button style="height:34px;padding:0 14px;border-radius:17px;border:0;font:600 13px Inter,system-ui;background:{t["accBg"] if i==0 else t["surf"]};color:{t["sel"] if i==0 else t["fg"]}">{x}</button>' for i,x in enumerate(['全部','景點','餐飲','購物','住宿']))
    inner=heroblock(t,'我的收藏','24 個地點','沖繩 14 · 首爾 6 · 京都 4',f'<div style="margin-top:14px;position:relative;display:flex;align-items:center;gap:8px;height:40px;border-radius:20px;background:{t["surf"]};padding:0 14px;color:{t["mut"]};font-size:14px">{ic("search",t["mut"],18)}搜尋收藏</div>',eyeicon='heart')
    inner+=f'<div style="display:flex;gap:6px;padding:16px 16px 0;overflow:hidden">{chips}</div>'
    inner+=group(t,'沖繩',row(t,'pin','美麗海水族館','景點 · 本部町')+row(t,'food','通堂拉麵','餐飲 · 那霸')+row(t,'bed','瀨良垣島飯店','住宿 · 恩納村'))
    return plainbar(t,'收藏',('search',))+scroll(t,inner)+tabbar(t,3)
def bot(t):
    inner=heroblock(t,'Bot 連線','讓你的 AI 幫你排行程','連上 Claude 或其他 AI，用對話新增景點、調整順序、記帳。',f'<a href="#" style="position:relative;margin-top:16px;display:flex;align-items:center;justify-content:center;gap:6px;height:48px;border-radius:24px;background:{t["fill"]};color:{t["onFill"]};text-decoration:none;font-weight:700">{ic("link",t["onFill"],18)}連接 Bot</a>',eyeicon='bot')
    pill=lambda x:f'<span style="font-size:12px;font-weight:600;color:{t["mut"]};border:1px solid {t["line"]};border-radius:10px;padding:2px 8px;margin-right:6px">{x}</span>'
    inner+=group(t,'已連接 2 個',row(t,'bot','Claude','可讀寫行程 · 全部行程',pill('MCP'))+row(t,'bot','家用排程','只能讀 · 沖繩自駕',pill('Token')))
    return plainbar(t,'Bot',())+scroll(t,inner)+tabbar(t,4)
def account(t):
    av=f'<div style="width:64px;height:64px;border-radius:32px;background:{t["fill"]};color:{t["onFill"]};display:grid;place-items:center;font-size:26px;font-weight:700;position:relative">R</div>'
    inner=f'''<section style="margin:8px 16px 0;border-radius:24px;padding:20px;background:linear-gradient(160deg,{t['accBg']} 0%,{t['sub']} 100%);display:flex;gap:16px;align-items:center">{av}<div><div style="font-size:22px;font-weight:700">Ray</div><div style="font-size:14px;color:{t['mut']}">5 個行程 · 加入 2024 年</div></div></section>'''
    inner+=group(t,'設定',row(t,'sun','外觀','跟隨系統')+row(t,'bell','通知','行程變更、分帳提醒')+row(t,'lock','登入與安全','2 個裝置登入中'))
    inner+=f'<div style="margin:20px 16px 0;background:{t["surf"]};border-radius:18px"><button style="width:100%;height:48px;border:0;background:none;color:#C4372C;font:600 16px Inter,system-ui">登出</button></div>'
    return plainbar(t,'帳號',(),back=True)+scroll(t,inner)
def mapp(t):
    pins=''.join(f'<div style="position:absolute;left:{x}px;top:{y}px;width:{36 if s else 28}px;height:{36 if s else 28}px;border-radius:50%;background:{t["fill"] if s else "#fff"};color:{t["onFill"] if s else "#2A1F18"};border:2px solid {"#fff" if s else t["acc"]};display:grid;place-items:center;font:700 13px Inter;box-shadow:0 2px 8px rgba(0,0,0,.25)">{n}</div>' for n,x,y,s in [(1,150,330,True),(2,90,420,False),(3,230,470,False),(4,260,390,False)])
    body=f'''<div style="position:absolute;inset:0;background:#E7E2D6"><svg width="390" height="844" aria-hidden="true" style="position:absolute;inset:0"><path d="M-10 600 C 100 520 200 560 400 480" stroke="#fff" stroke-width="14" fill="none"/><path d="M60 0 L 140 844" stroke="#fff" stroke-width="9" fill="none"/><path d="M0 250 L 390 330" stroke="#fff" stroke-width="7" fill="none"/><path d="M168 348 L 104 434 L 244 484 L 274 404" stroke="#2F7DD1" stroke-width="4" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/><rect x="250" y="40" width="200" height="200" fill="#CFE3EE"/></svg>{pins}</div>
<div style="position:absolute;top:56px;left:0;right:0;z-index:2">{daychips(t,'accent')}</div>
<section style="position:absolute;left:12px;right:12px;bottom:100px;border-radius:22px;background:{t['surf']};padding:16px;box-shadow:0 6px 24px rgba(0,0,0,.15);z-index:2"><div style="font:600 13px Inter;color:{t['accTxt']}">Day 1 · 第 1 站</div><div style="font-size:19px;font-weight:700;margin-top:2px">首里城</div><div style="font-size:14px;color:{t['mut']};margin-top:2px">09:00 – 11:00 · 世界遺產</div></section>'''
    return body+tabbar(t,1)

# desktop web
def desktop(t):
    side=''.join(f'<a href="#" style="display:flex;gap:10px;align-items:center;height:40px;padding:0 12px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:{700 if i==0 else 500};background:{t["accBg"] if i==0 else "transparent"};color:{t["sel"] if i==0 else t["fg"]}">{ic(n,t["sel"] if i==0 else t["mut"],18)}{l}</a>' for i,(n,l) in enumerate([('trip','行程'),('map','地圖'),('split','分帳'),('heart','收藏'),('bot','Bot')]))
    hero=f'''<section style="flex:none;border-radius:24px;padding:24px;background:linear-gradient(160deg,{t['accBg']} 0%,{t['sub']} 100%);position:relative;overflow:hidden"><svg width="200" height="200" viewBox="0 0 160 160" aria-hidden="true" style="position:absolute;right:-30px;top:-40px;opacity:.5"><circle cx="80" cy="80" r="70" fill="none" stroke="{t['acc']}"/><circle cx="80" cy="80" r="46" fill="none" stroke="{t['acc']}"/><circle cx="80" cy="80" r="22" fill="{t['acc']}" opacity=".25"/></svg>
<div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:{t['accTxt']}">{ic('pin',t['accTxt'],16)}沖繩 · 日本</div><h1 style="margin:8px 0 4px;font-size:30px;font-weight:700">2026 沖繩自駕五日遊</h1><div style="font-size:14px;color:{t['mut']}">7/1（三）– 7/5（日）· 4 位旅伴</div>
<div style="display:flex;gap:10px;margin-top:18px;max-width:460px;position:relative">{stat(t,'停留點','18')}{stat(t,'已記帳','¥42,300')}{stat(t,'出發倒數','12 天',True)}</div></section>'''
    mid=f'''<div style="flex:1;min-width:0;height:800px;overflow:hidden;padding:20px 24px;box-sizing:border-box;display:flex;flex-direction:column;gap:16px">{hero}<div style="margin:0 -16px">{daychips(t,'accent')}</div><div><div style="font:600 13px Inter;color:{t['accTxt']}">Day 1</div><h2 style="margin:2px 0;font-size:22px">7/1（三）那霸市區</h2></div><div>{timeline(t,t['node'],t['accBg'],True)}</div></div>'''
    mapcol=f'<div style="width:420px;flex:none;padding:20px 20px 20px 0;box-sizing:border-box"><div style="height:100%;border-radius:20px;background:#E7E2D6;position:relative;overflow:hidden"><svg width="400" height="760" aria-hidden="true"><path d="M0 500 C 120 420 220 460 400 380" stroke="#fff" stroke-width="14" fill="none"/><path d="M80 0 L 160 760" stroke="#fff" stroke-width="9" fill="none"/><path d="M190 300 L 130 390 L 270 440 L 300 360" stroke="#2F7DD1" stroke-width="4" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/></svg><div style="position:absolute;left:172px;top:282px;width:36px;height:36px;border-radius:50%;background:{t["fill"]};color:{t["onFill"]};border:2px solid #fff;display:grid;place-items:center;font:700 13px Inter">1</div></div></div>'
    return f'''<div style="display:flex;height:800px;background:{t['bg']}"><nav aria-label="主導覽" style="width:220px;flex:none;padding:20px 12px;box-sizing:border-box;border-right:1px solid {t['line']};display:flex;flex-direction:column;gap:4px"><div style="font-size:20px;font-weight:700;padding:4px 12px 16px">Tripline</div>{side}<div style="flex:1"></div><a href="#" style="display:flex;gap:10px;align-items:center;padding:8px 12px;text-decoration:none;color:{t['fg']};font-size:14px"><span style="width:28px;height:28px;border-radius:14px;background:{t['fill']};color:{t['onFill']};display:grid;place-items:center;font-weight:700;font-size:13px">R</span>Ray</a></nav>{mid}{mapcol}</div>'''

def dpage(title,body,t):
    s=page(title,body,t,800)
    return s.replace('width:390px;height:800px','width:1280px;height:800px').replace('"width":390','"width":1280')
new={
 'A2-trips.dc.html':('A 行程一覽：下一趟 hero',trips(L)),
 'A2-map.dc.html':('A 地圖：只在選中點與卡片',mapp(L)),
 'A2-expense.dc.html':('A 分帳：結算 hero＋一顆新增',expense(L)),
 'A2-favorites.dc.html':('A 收藏：數量 hero',fav(L)),
 'A2-bot.dc.html':('A Bot：介紹 hero＋連接',bot(L)),
 'A2-account.dc.html':('A 帳號：個人 hero',account(L)),
}
for f,(title,body) in new.items(): open('project/'+f,'w').write(page(title,body,L))
open('project/A3-desktop.dc.html','w').write(dpage('A 桌機網頁：行程頁',desktop(L),L))
open('project/A3-desktop-dark.dc.html','w').write(dpage('A 桌機網頁深色',desktop(D),D))
c=json.load(open('canvas-live.json'))
for i,(f,(title,_)) in enumerate(new.items()):
    c['boards'][f]={'x':i*470,'y':1600,'w':390,'h':844,'title':title}; c['order'].append(f)
c['boards']['A3-desktop.dc.html']={'x':0,'y':2780,'w':1280,'h':800,'title':'A 桌機網頁（同一套規則）'}
c['boards']['A3-desktop-dark.dc.html']={'x':1360,'y':2780,'w':1280,'h':800,'title':'A 桌機網頁深色'}
c['order']+= ['A3-desktop.dc.html','A3-desktop-dark.dc.html']
c['notes']['t2']={'x':0,'y':1340,'text':'A 套用到其他頁（App 與 Web 共用規則）','kind':'title1','maxW':2740}
c['notes']['t3']={'x':0,'y':2520,'text':'A 在桌機網頁','kind':'title1','maxW':2640}
c['notes']['shared']={'x':2820,'y':1600,'w':480,'fill':'orange','text':'每頁一個品牌區塊（hero），放在內容最上方、會捲走\n行程：行程資訊＋倒數\n行程一覽：下一趟\n分帳：應收／應付\n收藏：收藏數＋搜尋\nBot：介紹＋連接\n帳號：個人資料\n地圖例外：全版地圖沒有 hero，只在選中點、Day 與底部卡片用柔褐（Day 路線色不變）\n\nApp（Flutter）與 Web（React）用同一套 token、同一套規則，桌機只是 hero 放在中欄頂端'}
json.dump(c,open('project/canvas.json','w'),ensure_ascii=False)
