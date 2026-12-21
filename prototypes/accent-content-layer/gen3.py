import json, gen2
from gen import L, D, ic, ICON, page, timeline
ICON['share']='<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7"/>'
ICON['fillheart']=ICON['heart']
def gbtn(t,icons,prom=False):
    # 一組玻璃按鈕；prom=主要動作（實心柔褐，單獨一組）
    if prom:
        return f'<button aria-label="{icons[0][1]}" style="width:44px;height:44px;border-radius:22px;border:0;background:{t["fill"]};display:grid;place-items:center;box-shadow:0 2px 10px rgba(0,0,0,.15)">{ic(icons[0][0],t["onFill"],20)}</button>'
    inner=''.join(f'<button aria-label="{l}" style="width:44px;height:44px;border:0;background:none;display:grid;place-items:center">{ic(n,t["fg"],20,t["fg"] if n=="more" else "none")}</button>' for n,l in icons)
    return f'<div style="display:flex;border-radius:22px;background:{t["glass"]};backdrop-filter:blur(16px);box-shadow:0 2px 10px rgba(0,0,0,.10),inset 0 0 0 .5px rgba(255,255,255,.5)">{inner}</div>'
def navbar(t,leading='',trailing='',inline=''):
    # iOS 26/27：bar 本身透明，按鈕各自一塊玻璃；inline 標題只在捲動後出現
    fade=f'background:linear-gradient({t["bg"]} 0%,{t["bg"]}F2 62%,{t["bg"]}00 100%);backdrop-filter:blur(6px);-webkit-mask-image:linear-gradient(#000 78%,transparent)' if inline else f'background:linear-gradient({t["bg"]} 55%,{t["bg"]}00)'
    title=f'<div style="position:absolute;left:96px;right:96px;top:58px;text-align:center;font-weight:600;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{inline}</div>' if inline else ''
    return f'<header style="position:absolute;top:0;left:0;right:0;height:{172 if inline else 110}px;padding:48px 16px 0;box-sizing:border-box;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;{fade};z-index:2">{leading or "<div></div>"}{title}<div style="display:flex;gap:8px">{trailing}</div></header>'
def back(t): return gbtn(t,[('back','返回')])
def bigtitle(t,txt,sub=''):
    s=f'<div style="font-size:15px;color:{t["mut"]};margin-top:2px">{sub}</div>' if sub else ''
    return f'<div style="padding:0 20px 4px"><h1 style="margin:0;font-size:34px;font-weight:700;letter-spacing:-.01em">{txt}</h1>{s}</div>'
def tabbar(t,active):
    tabs=[('trip','行程'),('map','地圖'),('split','分帳'),('heart','收藏'),('bot','Bot')]
    items=''
    for i,(n,l) in enumerate(tabs):
        on=i==active; c=t['acc'] if on else t['fg']
        items+=f'<a href="#" aria-current="{"page" if on else "false"}" style="flex:1;height:54px;border-radius:27px;background:{"rgba(120,120,128,.14)" if on else "transparent"};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;color:{c};text-decoration:none;font-size:10px;font-weight:{600 if on else 500}">{ic(n,c,24,c if on else "none")}{l}</a>'
    return f'<nav aria-label="主分頁" style="position:absolute;left:20px;right:20px;bottom:24px;height:62px;padding:4px;box-sizing:border-box;border-radius:31px;background:{t["glass"]};backdrop-filter:blur(20px);box-shadow:0 8px 28px rgba(0,0,0,.14),inset 0 0 0 .5px rgba(255,255,255,.5);display:flex;z-index:2">{items}</nav>'
def body(t,inner,top=104): return f'<main style="position:absolute;inset:0;overflow:hidden;padding-top:{top}px;box-sizing:border-box">{inner}</main>'
def rings(t,s=160,o=.5,pos='right:-30px;top:-30px'):
    return f'<svg width="{s}" height="{s}" viewBox="0 0 160 160" aria-hidden="true" style="position:absolute;{pos};opacity:{o}"><circle cx="80" cy="80" r="70" fill="none" stroke="{t["acc"]}"/><circle cx="80" cy="80" r="46" fill="none" stroke="{t["acc"]}"/><circle cx="80" cy="80" r="22" fill="{t["acc"]}" opacity=".25"/></svg>'
def hero(t,eyebrow,title,sub,extra='',eyeicon='pin',h1=True):
    tag='h1' if h1 else 'h2'
    return f'<section style="margin:8px 16px 0;border-radius:28px;padding:20px;background:linear-gradient(160deg,{t["accBg"]},{t["sub"]});position:relative;overflow:hidden">{rings(t)}<div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:{t["accTxt"]};position:relative">{ic(eyeicon,t["accTxt"],16)}{eyebrow}</div><{tag} style="margin:6px 0 2px;font-size:{28 if h1 else 26}px;font-weight:700;letter-spacing:-.01em;position:relative">{title}</{tag}><div style="font-size:15px;color:{t["mut"]};position:relative">{sub}</div>{extra}</section>'
def stat(t,label,val,solid=False): return gen2.stat(t,label,val,solid)
def stats(t,items): return f'<div style="display:flex;gap:8px;margin-top:16px;position:relative">{"".join(stat(t,*x) for x in items)}</div>'
def ilist(t,header,rows):
    h=f'<div style="font-size:13px;color:{t["mut"]};margin:0 20px 6px;text-transform:none">{header}</div>' if header else ''
    return f'<section style="margin-top:22px">{h}<div style="margin:0 16px;background:{t["surf"]};border-radius:26px;overflow:hidden">{rows}</div></section>'
def irow(t,icon,title,meta,right='',last=False):
    ib=f'<div style="width:36px;height:36px;border-radius:18px;background:{t["sub"]};display:grid;place-items:center;flex:none">{ic(icon,t["acc"],19)}</div>' if icon else ''
    sep='' if last else f'box-shadow:inset 0 -.5px 0 {t["line"]}'
    return f'<a href="#" style="display:flex;gap:12px;align-items:center;min-height:60px;padding:10px 16px;box-sizing:border-box;text-decoration:none;color:{t["fg"]};{sep}">{ib}<div style="flex:1;min-width:0"><div style="font-size:17px">{title}</div><div style="font-size:14px;color:{t["mut"]};margin-top:1px">{meta}</div></div>{right}{ic("chev",t["mut"],15)}</a>'
def daystrip(t):
    out=''.join(f'<button style="flex:none;height:36px;padding:0 16px;border-radius:18px;border:0;font:600 15px Inter,system-ui;background:{t["accBg"] if i==1 else "transparent"};color:{t["sel"] if i==1 else t["mut"]}">Day {i}</button>' for i in range(1,6))
    return f'<div style="display:flex;gap:4px;padding:14px 16px 0;overflow:hidden">{out}</div>'
def daycard(t,n,date,title,meta,weather):
    return f'''<section style="margin:16px 16px 0;border-radius:24px;background:{t['accBg']};padding:14px 16px;display:flex;gap:14px;align-items:center">
<div style="width:54px;height:54px;border-radius:16px;background:{t['fill']};color:{t['onFill']};display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none"><div style="font-size:11px;font-weight:600;opacity:.85">Day</div><div style="font-size:22px;font-weight:700;line-height:1">{n}</div></div>
<div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600;color:{t['accTxt']}">{date}</div><div style="font-size:19px;font-weight:700">{title}</div><div style="font-size:14px;color:{t['mut']};margin-top:1px">{meta}</div><div style="display:flex;gap:6px;align-items:center;margin-top:4px;font-size:13px;color:{t['mut']}">{ic('sun',t['mut'],15)}{weather}</div></div></section>'''
def tl(t): return f'<section style="padding:16px 16px 0">{timeline(t,t["node"],t["accBg"],True)}</section>'

# 1 行程一覽 = A(下一趟 hero) + C(其他行程色帶卡)
def trips(t):
    def ccard(n,place,d):
        return f'<a href="#" style="display:block;text-decoration:none;color:{t["fg"]};border-radius:26px;overflow:hidden;background:{t["surf"]}"><div style="height:58px;background:linear-gradient(135deg,{t["accBg"]},{t["sub"]});position:relative;overflow:hidden;padding:12px 16px;box-sizing:border-box;display:flex;gap:6px;align-items:center;font-size:13px;font-weight:600;color:{t["accTxt"]}">{ic("pin",t["accTxt"],16)}{place}{rings(t,110,.45,"right:-16px;top:-40px")}</div><div style="padding:12px 16px 14px;display:flex;align-items:center"><div style="flex:1"><div style="font-size:17px;font-weight:600">{n}</div><div style="font-size:14px;color:{t["mut"]};margin-top:2px">{d}</div></div>{ic("chev",t["mut"],15)}</div></a>'
    inner=bigtitle(t,'行程')
    inner+=hero(t,'下一趟 · 沖繩','2026 沖繩自駕五日遊','7/1（三）– 7/5（日）· 4 位旅伴',stats(t,[('停留點','18'),('旅伴','4 人'),('出發倒數','12 天',True)]),h1=False)
    inner+=f'<div style="font-size:13px;color:{t["mut"]};margin:22px 20px 6px">其他行程</div><div style="display:flex;flex-direction:column;gap:12px;margin:0 16px">{ccard("首爾美食三日","首爾 · 韓國","9/12 – 9/14")}{ccard("京都賞楓","京都 · 日本","11/20 – 11/24")}</div>'
    return navbar(t,'',gbtn(t,[('plus','新增行程')]))+body(t,inner,96)+tabbar(t,0)
# 2 行程頁頂部 = A hero + B 每日色卡
def trip(t):
    inner=hero(t,'沖繩 · 日本','2026 沖繩自駕五日遊','7/1（三）– 7/5（日）· 4 位旅伴',stats(t,[('停留點','18'),('已記帳','¥42,300'),('出發倒數','12 天',True)]))
    inner+=daystrip(t)+daycard(t,1,'7/1（三）','那霸市區','4 個停留點 · 7 km · 10 小時','晴 31°C · 日落 19:24')+tl(t)
    return navbar(t,back(t),gbtn(t,[('share','分享'),('more','更多')]))+body(t,inner)+tabbar(t,0)
# 3 捲動後：hero 捲走、inline 標題出現、下一天的 B 色卡
def pinned_days(t,cur):
    out=''.join(f'<button aria-pressed="{"true" if i==cur else "false"}" style="flex:1;height:36px;border-radius:18px;border:0;font:600 15px Inter,system-ui;background:{t["accBg"] if i==cur else "transparent"};color:{t["sel"] if i==cur else t["fg"]}">Day {i}</button>' for i in range(1,6))
    return f'<div style="position:absolute;top:104px;left:16px;right:16px;z-index:3;display:flex;gap:2px;padding:4px;border-radius:22px;background:{t["glass"]};backdrop-filter:blur(16px);box-shadow:0 2px 10px rgba(0,0,0,.10),inset 0 0 0 .5px rgba(255,255,255,.5)">{out}</div>'
def trip_scrolled(t):
    stops=timeline(t,t['node'],t['accBg'],True)
    inner=f'<div style="margin-top:-14px"></div>'+daycard(t,2,'7/2（四）','北部・美麗海','5 個停留點 · 96 km · 11 小時','多雲 30°C · 日落 19:25')+tl(t)
    return f'<div style="position:absolute;inset:0;overflow:hidden">{body(t,inner,156)}</div>'+navbar(t,back(t),gbtn(t,[('share','分享'),('more','更多')]),'沖繩自駕五日遊')+pinned_days(t,2)+tabbar(t,0)
def expense(t):
    rows=irow(t,'food','牧志市場海鮮','小明付 · 4 人均分',f'<span style="font-size:17px;font-weight:600">¥8,400</span>')+irow(t,'car','租車 3 天','我付 · 4 人均分',f'<span style="font-size:17px;font-weight:600">¥24,000</span>')+irow(t,'bag','國際通伴手禮','阿華付 · 只有阿華',f'<span style="font-size:17px;font-weight:600">¥2,600</span>',True)
    inner=bigtitle(t,'分帳','沖繩自駕五日遊')+hero(t,'結算','你應收 ¥3,250','4 人 · 23 筆 · 總支出 ¥42,300',stats(t,[('我付了','¥14,100'),('我的份','¥10,850')]),'yen',False)+ilist(t,'7/1（三）',rows)
    return navbar(t,'',gbtn(t,[('more','更多')])+gbtn(t,[('plus','新增支出')],True))+body(t,inner,96)+tabbar(t,2)
def fav(t):
    chips=''.join(f'<button style="flex:none;height:34px;padding:0 14px;border-radius:17px;border:0;font:500 15px Inter,system-ui;background:{t["accBg"] if i==0 else t["surf"]};color:{t["sel"] if i==0 else t["fg"]}">{x}</button>' for i,x in enumerate(['全部','景點','餐飲','購物','住宿']))
    rows=irow(t,'pin','美麗海水族館','景點 · 本部町')+irow(t,'food','通堂拉麵','餐飲 · 那霸')+irow(t,'bed','瀨良垣島飯店','住宿 · 恩納村',last=True)
    search=f'<div style="margin:10px 16px 0;height:40px;border-radius:20px;background:rgba(120,120,128,.12);display:flex;align-items:center;gap:8px;padding:0 12px;color:{t["mut"]};font-size:17px">{ic("search",t["mut"],18)}搜尋收藏</div>'
    inner=bigtitle(t,'收藏')+search+hero(t,'我的收藏','24 個地點','沖繩 14 · 首爾 6 · 京都 4','','heart',False)+f'<div style="display:flex;gap:6px;padding:16px 16px 0;overflow:hidden">{chips}</div>'+ilist(t,'沖繩',rows)
    return navbar(t,'',gbtn(t,[('more','更多')]))+body(t,inner,96)+tabbar(t,3)
def bot(t):
    pill=lambda x:f'<span style="font-size:13px;color:{t["mut"]};margin-right:6px">{x}</span>'
    rows=irow(t,'bot','Claude','可讀寫行程 · 全部行程',pill('MCP'))+irow(t,'bot','家用排程','只能讀 · 沖繩自駕',pill('Token'),True)
    cta=f'<a href="#" style="position:relative;margin-top:16px;display:flex;align-items:center;justify-content:center;gap:6px;height:50px;border-radius:25px;background:{t["fill"]};color:{t["onFill"]};text-decoration:none;font-weight:600;font-size:17px">{ic("link",t["onFill"],18)}連接 Bot</a>'
    inner=bigtitle(t,'Bot')+hero(t,'Bot 連線','讓 AI 幫你排行程','連上 Claude 或其他 AI，用對話新增景點、調整順序、記帳。',cta,'bot',False)+ilist(t,'已連接 2 個',rows)
    return navbar(t)+body(t,inner,96)+tabbar(t,4)
def account(t):
    av=f'<div style="width:64px;height:64px;border-radius:32px;background:{t["fill"]};color:{t["onFill"]};display:grid;place-items:center;font-size:26px;font-weight:700;flex:none">R</div>'
    head=f'<section style="margin:8px 16px 0;border-radius:28px;padding:20px;background:linear-gradient(160deg,{t["accBg"]},{t["sub"]});display:flex;gap:16px;align-items:center;position:relative;overflow:hidden">{rings(t,130,.4,"right:-30px;top:-40px")}{av}<div style="position:relative"><div style="font-size:22px;font-weight:700">Ray</div><div style="font-size:15px;color:{t["mut"]}">5 個行程 · 加入 2024 年</div></div></section>'
    rows=irow(t,'sun','外觀','跟隨系統')+irow(t,'bell','通知','行程變更、分帳提醒')+irow(t,'lock','登入與安全','2 個裝置登入中',last=True)
    out=f'<div style="margin:22px 16px 0;background:{t["surf"]};border-radius:26px"><button style="width:100%;height:52px;border:0;background:none;color:#C4372C;font:400 17px Inter,system-ui">登出</button></div>'
    inner=f'<div style="padding:0 20px"><h1 style="margin:0;font-size:34px;font-weight:700">帳號</h1></div>'+head+ilist(t,'設定',rows)+out
    return navbar(t,back(t))+body(t,inner)
B={
 'H-trips.dc.html':('行程一覽：A 下一趟＋C 色帶卡',trips(L)),
 'H-trip.dc.html':('行程頁：A hero＋B 每日色卡',trip(L)),
 'H-trip-scrolled.dc.html':('行程頁捲動後：Day 列置頂、跟著目前這天切換',trip_scrolled(L)),
 'H-expense.dc.html':('分帳：主要動作是右上實心＋',expense(L)),
 'H-favorites.dc.html':('收藏',fav(L)),
 'H-bot.dc.html':('Bot',bot(L)),
 'H-account.dc.html':('帳號（push 頁）',account(L)),
 'H-trip-dark.dc.html':('行程頁深色',trip(D)),
}
for f,(title,b) in B.items(): open('project/'+f,'w').write(page(title,b,L if 'dark' not in f else D))
c=json.load(open('canvas-live.json'))
for i,(f,(title,_)) in enumerate(B.items()):
    c['boards'][f]={'x':i*470,'y':4000,'w':390,'h':844,'title':title}
    if f not in c['order']: c['order'].append(f)
c['notes']['t4']={'x':0,'y':3740,'text':'定案方向：A＋B＋C，依 iOS 27 慣例','kind':'title1','maxW':3700}
c['notes']['hig']={'x':3760,'y':4000,'w':500,'fill':'orange','text':'套用的 iOS 26／27 慣例\n• 標題列透明，按鈕各自一塊玻璃（返回一組、圖示一組、主要動作單獨一組）\n• 圖示優先；返回只用 chevron，不寫「返回」\n• 主分頁用大標題（34pt），捲動後縮成置中 inline 標題\n• 行程頁的大標題就是 hero 裡的行程名稱，不重複\n• 行程頁往下捲：Day 列置頂在標題列下方（獨立一塊玻璃），選中的 Day 跟著捲到的那天切換；點 Day 跳到那天\n• 主要動作一畫面只有一顆實心柔褐：分帳＝右上＋、Bot＝連接；倒數是狀態不是按鈕\n• tab bar 浮動玻璃、圖示單色，只有選中的圖示用柔褐＋實心\n• 列表用 inset grouped、圓角加大、列高 ≥ 60\n• 柔褐都在內容層：A hero、B 每日色卡、C 色帶卡、時間軸節點'}
json.dump(c,open('project/canvas.json','w'),ensure_ascii=False)
