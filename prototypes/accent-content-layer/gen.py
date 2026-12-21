import json
L=dict(bg='#FFFBF5',surf='#FFFFFF',fg='#2A1F18',mut='#6F5A47',acc='#8A6038',accTxt='#8A6038',sub='#F6EFE6',accBg='#F1E8DE',fill='#8A6038',onFill='#FFFFFF',line='#E9DFD3',glass='rgba(255,251,245,.82)',sel='#6F4C2C',node='#8A6038')
D=dict(bg='#1C1C1E',surf='#2C2C2E',fg='#F5F5F7',mut='#AEAEB2',acc='#D0A576',accTxt='#E5C39F',sub='#2A2418',accBg='#3A3020',fill='#D0A576',onFill='#1C1C1E',line='#3A3A3C',glass='rgba(44,44,46,.82)',sel='#D0A576',node='#D0A576')
ICON={
'back':'<path d="M15 5l-7 7 7 7"/>',
'more':'<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
'plus':'<path d="M12 5v14M5 12h14"/>',
'trip':'<rect x="4" y="7" width="16" height="12" rx="2"/><path d="M9 7V5h6v2"/>',
'map':'<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
'split':'<path d="M7 7h10l-3-3M17 17H7l3 3"/>',
'heart':'<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
'bot':'<rect x="5" y="8" width="14" height="10" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
'pin':'<path d="M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
'car':'<path d="M5 16V11l2-4h10l2 4v5"/><path d="M4 16h16"/><circle cx="8" cy="17" r="1.5"/><circle cx="16" cy="17" r="1.5"/>',
'cal':'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
'sun':'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
}
def ic(n,c,s=22,fill_='none'):
    return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="{fill_}" stroke="{c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICON[n]}</svg>'
def topbar(t,title='2026 沖繩自駕五日遊'):
    return f'''<header style="position:absolute;top:0;left:0;right:0;height:96px;padding:44px 8px 0;box-sizing:border-box;display:flex;align-items:center;gap:4px;background:{t['glass']};backdrop-filter:blur(20px);z-index:2">
<button aria-label="返回" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic('back',t['fg'])}</button>
<div style="flex:1;font-weight:600;font-size:17px;color:{t['fg']};text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{title}</div>
<button aria-label="新增" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic('plus',t['fg'])}</button>
<button aria-label="更多" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic('more',t['fg'],22,t['fg'])}</button>
</header>'''
def tabbar(t,active=0):
    tabs=[('trip','行程'),('map','地圖'),('split','分帳'),('heart','收藏'),('bot','Bot')]
    items=''
    for i,(n,l) in enumerate(tabs):
        on=i==active
        c=t['sel'] if on else t['mut']
        bg=t['accBg'] if on else 'transparent'
        items+=f'<a href="#" aria-current="{"page" if on else "false"}" style="flex:1;height:52px;border-radius:26px;background:{bg};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:{c};text-decoration:none;font-size:11px;font-weight:{700 if on else 500}">{ic(n,c,22,c if on and n in ("heart",) else "none")}{l}</a>'
    return f'<nav aria-label="主分頁" style="position:absolute;left:12px;right:12px;bottom:22px;height:64px;padding:6px;box-sizing:border-box;border-radius:32px;background:{t["glass"]};backdrop-filter:blur(20px);box-shadow:0 6px 24px rgba(0,0,0,.12);display:flex;gap:2px;z-index:2">{items}</nav>'
def daychips(t,mode):
    out=''
    for i in range(1,6):
        on=i==1
        if mode=='plain':
            bg=t['surf'] if on else 'transparent'; c=t['fg'] if on else t['mut']
        else:
            bg=t['accBg'] if on else 'transparent'; c=t['sel'] if on else t['mut']
        out+=f'<button style="flex:1;height:36px;border:0;border-radius:18px;background:{bg};color:{c};font:600 13px Inter,system-ui;{"box-shadow:0 1px 3px rgba(0,0,0,.08)" if on and mode=="plain" else ""}">Day {i}</button>'
    return f'<div style="display:flex;gap:4px;padding:4px;border-radius:22px;background:{t["glass"] if mode!="plain" else t["line"]+"66"};margin:0 16px">{out}</div>'
STOPS=[('首里城','景點','世界遺產，琉球王朝的象徵','13 min · 6.6 km'),('波上宮','景點','沖繩最古老的神社','20 min · 開車'),('國際通','購物','沖繩最熱鬧的商店街','10 min · 步行'),('牧志公設市場','餐飲','當地人的廚房，品嚐新鮮海產','')]
def timeline(t,nodecolor,linecolor,typechip):
    out=''
    for i,(n,ty,d,tr) in enumerate(STOPS,1):
        chip=f'<span style="font-size:12px;font-weight:600;color:{t["accTxt"]};background:{t["sub"]};padding:2px 8px;border-radius:10px">{ty}</span>' if typechip else f'<span style="font-size:12px;font-weight:600;color:{t["mut"]}">{ty}</span>'
        out+=f'''<div style="display:flex;gap:12px;position:relative">
<div style="width:28px;display:flex;flex-direction:column;align-items:center"><div style="width:26px;height:26px;border-radius:13px;border:2px solid {nodecolor};color:{nodecolor};font:700 12px Inter,system-ui;display:grid;place-items:center;background:{t["bg"]}">{i}</div><div style="flex:1;width:2px;background:{linecolor};min-height:20px"></div></div>
<div style="flex:1;padding-bottom:14px"><div style="font-size:17px;font-weight:700;color:{t["fg"]}">{n}</div><div style="display:flex;gap:8px;align-items:center;margin-top:4px">{chip}</div><div style="font-size:14px;color:{t["mut"]};margin-top:4px">{d}</div>{f'<div style="margin-top:10px;display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:600;color:{t["fg"]};border:1px solid {t["line"]};border-radius:14px;padding:4px 10px">{ic("car",t["mut"],16)}{tr}</div>' if tr else ''}</div>
</div>'''
    return out
def page(title,body,t,h=844,tweak=False):
    return f'''<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;display=swap">
<style>
body{{margin:0}}
a{{color:{t['accTxt']}}}a:hover{{color:{t['fg']}}}
button{{cursor:pointer}}
</style>
</helmet>
<div style="width:390px;height:{h}px;position:relative;overflow:hidden;background:{t['bg']};font-family:Inter,'PingFang TC',system-ui,sans-serif;color:{t['fg']}">
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":390,"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''
def scroll(t,inner):
    return f'<main style="position:absolute;inset:0;overflow:hidden;padding-top:96px;box-sizing:border-box">{inner}</main>'
# 現況
def baseline(t):
    inner=f'''<div style="height:12px"></div>{daychips(t,'plain')}
<section style="padding:20px 16px 0"><div style="font:600 11px Inter;letter-spacing:.14em;color:{t['mut']}">Day 1</div><h1 style="margin:4px 0 2px;font-size:28px;font-weight:700">2026-07-01（三）</h1><div style="font-size:13px;color:{t['mut']}">4 個停留點 · 7 km · 預估 10 小時</div></section>
<section style="padding:24px 16px 0"><div style="display:flex;justify-content:space-between;font-size:13px;color:{t['mut']};margin-bottom:12px"><span>行程</span><span>4 個停留點</span></div>{timeline(t,t['fg'],t['line'],False)}</section>'''
    return topbar(t)+scroll(t,inner)+tabbar(t,0)
# A hero
def hero(t,dark=False):
    inner=f'''<section style="margin:8px 16px 0;border-radius:24px;padding:20px;background:linear-gradient(160deg,{t['accBg']} 0%,{t['sub']} 100%);position:relative;overflow:hidden">
<svg width="160" height="160" viewBox="0 0 160 160" aria-hidden="true" style="position:absolute;right:-30px;top:-30px;opacity:.5"><circle cx="80" cy="80" r="70" fill="none" stroke="{t['acc']}" stroke-width="1"/><circle cx="80" cy="80" r="46" fill="none" stroke="{t['acc']}" stroke-width="1"/><circle cx="80" cy="80" r="22" fill="{t['acc']}" opacity=".25"/></svg>
<div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:{t['accTxt']}">{ic('pin',t['accTxt'],16)}沖繩 · 日本</div>
<h1 style="margin:8px 0 4px;font-size:26px;font-weight:700;color:{t['fg']};position:relative">2026 沖繩自駕五日遊</h1>
<div style="font-size:14px;color:{t['mut']}">7/1（三）– 7/5（日）· 4 位旅伴</div>
<div style="display:flex;gap:8px;margin-top:16px">
<div style="flex:1;border-radius:14px;background:{t['surf']};padding:10px 12px"><div style="font-size:11px;color:{t['mut']}">停留點</div><div style="font-size:20px;font-weight:700">18</div></div>
<div style="flex:1;border-radius:14px;background:{t['surf']};padding:10px 12px"><div style="font-size:11px;color:{t['mut']}">已記帳</div><div style="font-size:20px;font-weight:700">¥42,300</div></div>
<div style="flex:1;border-radius:14px;background:{t['fill']};color:{t['onFill']};padding:10px 12px"><div style="font-size:11px;opacity:.85">出發倒數</div><div style="font-size:20px;font-weight:700">12 天</div></div>
</div></section>
<div style="height:14px"></div>{daychips(t,'accent')}
<section style="padding:18px 16px 0"><div style="font:600 13px Inter;color:{t['accTxt']}">Day 1</div><h2 style="margin:2px 0 2px;font-size:22px;font-weight:700">7/1（三）那霸市區</h2><div style="font-size:13px;color:{t['mut']}">4 個停留點 · 7 km · 預估 10 小時</div></section>
<section style="padding:16px 16px 0">{timeline(t,t['node'],t['accBg'],True)}</section>'''
    return topbar(t,'')+scroll(t,inner)+tabbar(t,0)
# B day card
def daycard(t):
    inner=f'''<div style="height:12px"></div>{daychips(t,'accent')}
<section style="margin:16px 16px 0;border-radius:20px;background:{t['accBg']};padding:16px 18px;display:flex;gap:14px;align-items:center">
<div style="width:56px;height:56px;border-radius:16px;background:{t['fill']};color:{t['onFill']};display:flex;flex-direction:column;align-items:center;justify-content:center"><div style="font-size:11px;font-weight:600;opacity:.85">Day</div><div style="font-size:22px;font-weight:700;line-height:1">1</div></div>
<div style="flex:1"><div style="font-size:18px;font-weight:700">7/1（三）那霸市區</div><div style="font-size:13px;color:{t['mut']};margin-top:2px">4 個停留點 · 7 km · 10 小時</div><div style="display:flex;gap:6px;align-items:center;margin-top:6px;font-size:13px;font-weight:600;color:{t['accTxt']}">{ic('sun',t['accTxt'],16)}晴 31°C · 日落 19:24</div></div>
</section>
<section style="padding:20px 16px 0">{timeline(t,t['node'],t['accBg'],True)}</section>'''
    return topbar(t)+scroll(t,inner)+tabbar(t,0)
# C trip list
TRIPS=[('2026 沖繩自駕五日遊','沖繩 · 日本','7/1 – 7/5','12 天後出發',True),('首爾美食三日','首爾 · 韓國','9/12 – 9/14','',False),('京都賞楓','京都 · 日本','11/20 – 11/24','',False)]
def triplist(t):
    cards=''
    for n,place,d,badge,first in TRIPS:
        b=f'<span style="font-size:12px;font-weight:700;color:{t["onFill"]};background:{t["fill"]};padding:3px 10px;border-radius:12px">{badge}</span>' if badge else ''
        cards+=f'''<a href="#" style="display:block;text-decoration:none;color:{t['fg']};border-radius:20px;overflow:hidden;background:{t['surf']};box-shadow:0 1px 3px rgba(0,0,0,.06)">
<div style="height:{96 if first else 64}px;background:linear-gradient(135deg,{t['accBg']},{t['sub']});position:relative;padding:12px 16px;box-sizing:border-box;display:flex;justify-content:space-between;align-items:flex-start">
<div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:{t['accTxt']}">{ic('pin',t['accTxt'],16)}{place}</div>{b}
<svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true" style="position:absolute;right:-20px;bottom:-60px;opacity:.45"><circle cx="60" cy="60" r="54" fill="none" stroke="{t['acc']}"/><circle cx="60" cy="60" r="32" fill="none" stroke="{t['acc']}"/></svg></div>
<div style="padding:12px 16px 14px"><div style="font-size:17px;font-weight:700">{n}</div><div style="display:flex;gap:6px;align-items:center;font-size:13px;color:{t['mut']};margin-top:4px">{ic('cal',t['mut'],15)}{d}</div></div></a>'''
    inner=f'''<section style="padding:4px 16px 0"><h1 style="margin:0 0 14px;font-size:32px;font-weight:700">行程</h1><div style="display:flex;flex-direction:column;gap:14px">{cards}</div></section>'''
    top=f'''<header style="position:absolute;top:0;left:0;right:0;height:96px;padding:44px 8px 0;box-sizing:border-box;display:flex;align-items:center;justify-content:flex-end;gap:4px;background:{t['glass']};backdrop-filter:blur(20px);z-index:2"><button aria-label="新增行程" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic('plus',t['fg'])}</button></header>'''
    return top+scroll(t,inner)+tabbar(t,0)
files={
 'Main.dc.html':('現況：黑白比例高',baseline(L),L),
 'A-hero.dc.html':('A 行程頂部品牌區塊',hero(L),L),
 'B-day-card.dc.html':('B 每日摘要色卡',daycard(L),L),
 'C-trip-cards.dc.html':('C 行程卡目的地色帶',triplist(L),L),
 'A-hero-dark.dc.html':('A 深色',hero(D,True),D),
}
for f,(title,body,t) in files.items():
    open('project/'+f,'w').write(page(title,body,t))
boards={};order=[]
titles={'Main.dc.html':'現況：柔褐只剩選中與按鈕','A-hero.dc.html':'A 行程頂部品牌區塊（會捲走）','B-day-card.dc.html':'B 每日摘要色卡＋時間軸柔褐','C-trip-cards.dc.html':'C 行程一覽：目的地色帶卡','A-hero-dark.dc.html':'A 深色模式'}
for i,f in enumerate(files):
    boards[f]={'x':i*470,'y':0,'w':390,'h':844,'title':titles[f]}
    order.append(f)
notes={
 't1':{'x':0,'y':-300,'text':'主色顯示區域：三種做法','kind':'title1','maxW':2270},
 'rules':{'x':0,'y':980,'w':560,'text':'共用規則（HIG Branding 2026-09）\n✅ 柔褐放在內容層、會捲動的區塊：行程 hero、每日摘要、行程卡色帶、時間軸節點\n✅ chrome 只留點狀用色：主要動作、選中的 tab／Day、狀態 badge（倒數）\n❌ 標題列、tab bar 整片上色；同畫面多顆實心柔褐鈕；非互動文字用柔褐\n每個用色要說得出屬於：主要／選中／狀態／品牌區塊／可互動','fill':'orange'},
 'pick':{'x':640,'y':980,'w':520,'text':'怎麼選\nA 最有「品牌感」、改動集中在行程頁頂部\nB 每天都有色塊，捲動時一路有柔褐，但比 A 多一層卡片\nC 只動行程一覽，行程頁仍偏黑白\n可以組合：例如 A＋C，或 B＋C','fill':'yellow' if False else 'teal'},
}
json.dump({'v':3,'createdOnFiles':{'v':1,'at':'2026-12-21T15:00:00Z'},'title':'主色顯示區域原型','launch':{'view':'canvas'},'pages':[],'boards':boards,'order':order,'notes':notes,'designSystems':[]},open('project/canvas.json','w'),ensure_ascii=False)
