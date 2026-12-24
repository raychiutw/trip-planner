import pathlib,sys
d=pathlib.Path(__file__).parent;sg=lambda k,o,l:'<div class="sg" role="group" aria-label="%s">'%l+''.join(f'<button type="button" data-s="{k}:{a}">{b}</button>' for a,b in o)+'</div>'
h=f'''<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tripline 改版原型</title>
<meta name="claude:search" content="Tripline 旅遊行程 App 與 Web 的可操作改版原型，對齊 Apple 內建 App。包含行程、停留點、地圖、筆記、分帳、收藏、帳號、Bot、登入與邀請的所有主要頁面與深層頁面，可切換 App、Web、手機、iPad、桌機、淺色與深色。也稱 UI prototype、設計稿、mockup。">
<style>{(d/'style.css').read_text()}</style></head><body>
<header id="top"><h1>Tripline 改版原型<small>丟棄式原型，資料與地圖都是示意，不會真的儲存</small></h1>{sg('p',[('app','App'),('web','Web')],'版本')}{sg('d',[('phone','手機'),('pad','iPad'),('desk','桌機')],'寬度')}{sg('t',[('light','淺色'),('dark','深色')],'外觀')}</header>
<details id="gap"></details>
<main id="wrap"><nav id="list" aria-label="畫面"></nav><select id="pick" aria-label="選畫面"></select><section id="stage"><div id="fit"><div id="dev"></div></div><div id="log" role="status"></div><div id="others" aria-label="同一頁在其他寬度"></div></section><aside id="info"></aside></main>
<script>{(d/'app.js').read_text()}</script></body></html>'''
(d/'index.html').write_text(h);print(len(h))
