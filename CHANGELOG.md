# 更新记录

## 1.8.0 — 2027-01-01
- 「问我」看照片（Bryan 01-01 通话「可以让用户拍照或者从 album 加入照片…让这个 AI 去读」，设计图 19 到 22，21:26 说 Ok）。服务器 op read 只抄字（functions/ask.js READ），日期、园地、物品、单位和要问的问题全部在 pages/askphoto.js 算；回答走 op ask + places，一起打的字走 op fill。一次发送算一题，最多 5 张 JPEG，不存在服务器。
- 帮我开单（access/askOrder，默认只有超级管理员，也要有 assign）：打开 newtask?fill=…，只填不存。区块和人不填。不清楚的留空，用料编辑器会挡。日期不连着分开开。
- 新工作：st.mats 用 med.raw()，换园地、日期时填了一半的用料不会不见。
- 问我清单：ask_photo、ask_order、askOrder 开关；task_rounds 去掉找不到的黄色圈。
- 测试：askphoto-test.js、ask-test.js、ask-photo.mjs（编的照片，workflow ask-photo.yml 也用真的 Gemini）、ask-box.mjs（Chrome 和 Safari）。

## 1.7.8 — 2027-01-01
- 修：一天的单（按计划的日期）如果手机记得整段总量（dp.matsEach），get() 给 total，rowsOf 不乘轮数，用量记录少一半。现在 eachOf(tk, each)：计划一天的单一律 day；editor 的 eff() 跟画面一致；几天的整段总量提早一天做完仍然不乘。测试 tools/shots/roundsday.mjs（先重现再修）。

## 1.7.7 — 2027-01-01
- 一天几轮（Bryan 01-01 通话，照设计图）：tasks.rounds（没有 = 1）；每天的量 × 轮数 × 天数，整段总量不乘。新工作、做完、改旧单、复制、上次配方、确认窗、文字、问我都跟着。
- 旧版 app 不会把多轮的单存回一轮：rules 要 matsAt == request.time（任务）和 rv 2（用量记录）才让改多轮单的用料。
- 问我：task_rounds。测试：rules-rounds.test.mjs、tools/shots/rounds.mjs。

## 1.7.6 — 2027-01-01
- 规则（Bryan 01-01 通话）：「只要有新功能或者功能有 update，你都要 update 这个清单」，写在 CLAUDE.md。deploy.yml 多一步 tools/check/howto-check.js：有新的页面、权限、一个人一个人开的开关或设定分页，而「问我」的清单没有，就不上线。
- 「问我」补上 7 种：video_keep、soil_edit、soil_compare、rain_edit、tree_tag、ask_clear、ask_newline；soil_add 和 rain_add 说明可以放照片或视频。
- 清单里没有的功能（Bryan 01-01 通话选的句子）：how_to 的 topic not_in_list → cannot no_function → ask_cNoHow「没有找到相关的功能。你可以换个讲法再问，或者问超级管理员。」；超级管理员自己问时不写后半句（ask_cNoHowSuper）。没有按钮。

## 1.7.5 — 2027-01-01
- 「问我」教怎样用（Bryan 01-01 通话，设计图 15 到 18）：pages/askhow.js，60 多种，每一种有步骤、在哪一页、谁可以、要按的地方（黄色圈 .qa-ring）。AI 只选 how_to 的 topic（functions/ask.js HOW、HOW_ARGS、howArgs），句子都是 app 自己的字，所以 11 种语言都跟按钮上的字一样。只打开那一页或那个窗口，不按开关，不保存。
- 没有权限：「你的权限不足，请联系超级管理员获得权限」加一行原因，没有按钮；「地图」权限也照看。工人只有工人用得到的。
- 开始问题加「怎样开一个新账号？」（可以加人的人）和「怎样开启手机通知？」（工作 app，手机可以开而还没有开的人）。
- 一个区块以上的土壤数值，没有问最高或最低时两个都说。
- 测试：tools/check/ask-how.mjs（每个角色、两个 app、每一种都打开看圈在不在）、ask-howai.mjs（真的 Gemini，11 种语言）、.github/workflows/ask-how.yml、ask-test.js。

## 1.7.4 — 2027-01-01
- 「地图」权限（Bryan 01-01 通话）：L.PERMS.map = 超级管理员、管理层；经理、工人默认关，「这个人的权限」一个一个开（工人只显示这一个，permOver 只留 map，functions saveUser 同样）。地图页 perm map；选单、底部（不能开的换成更多）、首页、总览地图、天气的在地图上看、树资料页小地图都跟着。工作、问题里的位置小地图（pointsMap、sessMap）保留，只有位置。
- 测试：tools/shots/mapperm.mjs。

## 1.7.3 — 2027-01-01
- 土壤记录窗口：照片框放回窗口内容里（对齐），没有更改权限时备注也锁住；自己消息上的「已保留」颜色看得清楚。

## 1.7.2 — 2027-01-01
- 土壤记录的照片和视频（Bryan 01-01 通话，「跟那个雨量的一样」，视频「十秒以内」）：rain.js mediaPick 变成共用（col、秒数），ops.js readingSheet 新记录用它（measurements，10 秒），打开旧记录显示 PC.photos 和视频；列表日期旁小图标。
- 权限：登录标记 soil（functions/rainclaims.js 从 access/soil + soilEdit，index.js 名单触发），storage.rules soilOn() 管 measurements 的照片和视频；app-base rainMark 两个标记一起看。firestore.rules：自己填的记录，照片和视频的网址之后补上（不加不减）。
- 填雨量视频改最长 10 秒（Bryan 01-01「一起改成 10 秒」）；已存的、还在排队上传的不变；聊天视频仍 30 秒。
- 聊天视频（Bryan 01-01 通话）：工作对话和私聊最上面一行 chatVideoNote（满 90 天自动删除，超级管理员的设定；长按保留）；过期字 chatVideoExp 改长。
- 「保留」：消息菜单（长按视频也开），keep = {by, at}；发的人或经理以上保留，只有经理以上取消，满 90 天的先问（chatUnkeepOld）。firestore.rules 两个聊天都管，私聊只有那两人。functions/videos.js：分页往下走，交易里再读 keep，有 keep 就跳过，先标过期再删档案。照片、语音不变。
- 测试：rules-soil（照片、视频、storage）、rules-keep、rainclaims-test、videos-test（假资料）、tools/shots/soilmedia.mjs、keepvideo.mjs。

## 1.7.1 — 2027-01-01
- 土壤一个人一个人开（Bryan 01-01 通话）：App.FEATS soil（parts soil / soilEdit / soilDel，own = soilEdit.own），设定 > 土壤记录。没列的人：超级管理员开，其他人关（管理层也关）。App.can('measure') 改看 access/soil；角色表（logic.js PERMS）拿掉 measure。
- 关掉的人：选单、更多、首页按钮、总览卡、地图区块颜色、导出、问我（functions/ask.js）、超出范围的通知（functions/notify.js）都没有；直接网址回首页。开关一改，选单马上跟着（App.rebuild）。
- firestore.rules measurements：读 = soil；填 = soil 且是自己；改 = soilEdit，或自己填的 12 分钟内（srv，soilEdit.own）；删除 = 标记 deleted，soilDel；不能真删；by、site、srv 不能改。导入要有 soilEdit。
- 字：确认补录的说明不说「上面」（cf_backNote）；土壤导出说园地和土壤项目。
- 测试：tools/check/rules-soil.test.mjs（rules-test.yml）、tools/shots/soilperm.mjs；soilshots、confirmshots 也跑过。

## 1.7.0 — 2027-01-01
- 土壤（Bryan 01-01 通话，多次）：测量改名土壤 / Soil / Tanah（管理 4 种、工人 7 种语言），土壤图标，在天气下面；手机「更多」里在报表的天气后面。设定 measure 分页叫土壤项目，栏位「项目名称」（soilItemName，仓库的 itemName 不动）。
- 比较园地（ops.js compareView）：下拉（DPUI.menu，从按钮左边开）选园地，第一个是全部园地，「加一个园地」，× 拿掉，选过的不再出现；柱状图 = 各区块在时间段里最新一次的平均，横条从最低附近开始并写明，正常范围只说一次（连超出范围）；线形图 = 每月平均，「当月的平均」，不再有自己的 1年/全部；没有记录写明，不当 0。
- 时间段（从、到）给两种图和导出；导出资料用同一个 PX.measure，预先填好选的园地和时间段（Excel / CSV）。项目超过 3 个时切换换行。
- 派工作确认视窗（tasks.js confirmSend）：工作、园地、区块、日期、工人、用料、说明；回去改 / Esc / 点外面都保留；确认只能按一次。补录时按钮写「补录」，底部写「请检查好再按补录」，视窗「确认补录？」加说明。两个 app 都是同一页。
- 测试：tools/shots/soilshots.mjs、confirmshots.mjs，加上 sendsum、matsbox、backfill、siteorder、refresh。

## 1.6.10 — 2027-01-01
- 设定 > 园地和区块（Bryan 01-01）：列表和上下箭头用这个人自己的园地顺序（App.orderSites / App.saveSiteOrder），跟地图拖的同一个；另一台装置拖了，这里马上跟着变（dp-siteorder）。sites.order（没拖过的人看到的预设顺序）不再被箭头改。每个人只改自己的（Bryan："都是跟自己的账号吧"）。
- 新字 sitesOrderMine（4 种管理语言和 7 种工人语言）。
- 测试：tools/shots/siteorder.mjs。

## 1.6.9 — 2027-01-01
- 「问我」的格子可以换行（Bryan 01-01）：input 改成 textarea，最高约 5 行，再多就在里面滚动，发出后缩回。电脑（hover 加 fine pointer）Enter 发出、Shift + Enter 换行；手机和平板换行键换行、箭头发出；Cmd / Ctrl + Enter 到处都发出。选字的 Enter（isComposing、keyCode 229）不发出。
- 问题照分行显示和保存；给 AI 的还是一行。
- 测试：tools/check/ask-box.mjs（Chrome 和 WebKit）、ask-keep.mjs。

## 1.6.8 — 2027-01-01
- iPhone（Bryan 01-01 录影）：app 开久了，底部那排（.dock）和顶部那排（.top）跟着页面跑，关了再开才好。原因没证明；最像 iPhone 看到的画面（visualViewport）在一个变高的页面框里移动。现在看到的画面和框对不上时，两排用 translateY 移到看到的画面上；对得上时（平常）完全不动，打字时也不动。那时拉下不刷新（app-base.js）。
- 新工作底部摘要的天数不再断行（sumDates 用不断行的空格）。
- 测试：tools/shots/vvbars.mjs（WebKit，模拟那个状态）。

## 1.6.7 — 2027-01-01
- 新工作底部那一行的中间（Bryan 01-01）：工作 · 园地 · 日期（sumDates），没选的部分不写；园地超过两个写前两个加「等 N 个园地」（sumSitesMore）。电脑一行，手机和 iPad 在按钮上面，最多两行。表格一改就更新。
- 测试：tools/shots/sendsum.mjs（12 个园地，两个 app，手机、iPad、电脑，Chrome 和 WebKit）。

## 1.6.6 — 2027-01-01
- 补录的工作（Bryan 01-01）：历史里的「提交」和「提交时间」改用建立人（by/byName）和建立时间（createdAt），只改显示；存的 submittedAt 还是工作那天 17:00，准时完成、排名、报表照旧（tasks.js historyHtml）。同时间的步骤，后做的放上面。
- 已通过的工作，检查卡不再写「还没提交，可以先看目前进度。」
- 测试：tools/shots/backfill.mjs。

## 1.6.5 — 2027-01-01
- 新工作的用料（Bryan 01-01 电话）：用量格子 172 像素宽，拿掉上下箭头，提示「一天用」，几天的工作选填总数时写「总共用」（matUseDay、matUseTotal）。有物品没填用量就挡住派工作（本来就挡）：每一格没填的都红框，页面移到第一格，提示写出物品名字（matNoQty），填了红框就消失（mats.js showHalf）。底部那一行不再写「都填好了，可以发出」，改成「请检查好再按派工作」（checkSend）。有底部那一行的页面，提示移到那一行上面。
- 测试：tools/shots/matsbox.mjs（两个 app，手机、iPad、电脑）。

## 1.6.4 — 2027-01-01
- 电脑 Safari 开始时不再等 Google 的弹出式登入小工具（apis.google.com 和 firebaseapp.com 的框）。Firebase 在 Safari 上会先载入它才说谁登入了，而且没有时间限制，所以不回答它的网络（Bryan 公司的 Wi-Fi）会让开始画面一直转。这个 app 只用短信验证码登入，所以改成需要时才载入，跟 Chrome 一样（core.js）。登入和储存在装置上的资料都不变。
- 开始等超过 15 秒，转圈下面显示一行 bootSlow（所有语言）。
- 测试：tools/shots/hang.mjs（WebKit）。

## 1.6.3 — 2027-01-01
- 所有选园地的地方（两个 app 的园地选单、园地按钮、选园地清单、筛选和表格）都照每个人在地图上拖好的顺序；顺序在每一页都从帐号拿，没开过地图的装置也一样；没选过园地时默认第一个也照顺序。Excel 导出和报表里的排列不变。

## 1.6.2 — 2027-01-01
- 「问我」进工作 app（右上角，11 种语言），名单还是 设定 > 问我。三个查资料的档案第一次用才下载，离线也有。
- 伺服器范围（functions/ask.js scope）：没有派工权限的人，工作、上次做的工作、问题只查自己的；问到别人的名字就拒绝；别的园一律说权限不足。树的坐标 Excel 要「树和区块」权限。
- 按的问题（CHIP）查什么是固定的，不经过 AI 选。回答一定跟问句同一种语言，数字写法统一；公告会翻译，缅甸话除外（翻译试过不准，只讲有几条、谁写的、几时）。Google 忙的时候会多等几次。
- 总览的园地（选单、今天的工作、本季产量、用量图）照每个人在地图上拖的顺序，别的装置也一样（tools/shots/dashorder.mjs）。
- 测试：tools/check/ask-work.mjs（11 种语言，工人和经理，示范园，真的 Gemini）。

## 1.6.1 — 2027-01-01
- 「问我」的聊天记录留在本机 30 天（IndexedDB dp-ask，每个人分开；打开时删掉过期的），重新打开还看得到，按天分日期。只存问句、回答和小卡片，不存 Excel 的内容；旧回答的下载会重新查一次，照现在的权限。
- 上面写明只保存 30 天、只存在现在这个装置。「清空」先问一次。
- 追问只看 6 小时内的前三句。测试：tools/check/ask-keep.mjs（示范园，假的 AI）。

## 1.6.0 — 2027-01-01
- 「问我」（只在管理系统）：functions/ask.js 检查谁可以问、每天上限、页面权限和园地，Gemini（gemini-3.5-flash-lite，lke-plantation 自己的 Google Cloud 帐号，没有 key）只选要查什么；shared/pages/askdata.js 用本人的登入和各页面同一套算法查；回一句话前，伺服器核对句子里每个数字都在资料里。
- 名单 access/askMe（on、max）和 access/askData（on），设定 > 问我 开关，只有超级管理员可以改。askDays/{日} 只记次数和用量，不存问题。
- 「拿资料」：用原有的导出（exports.js X.direct），跟「导出资料」一样写进导出记录。
- 测试：tools/check/ask-test.js（每次部署都跑），tools/check/ask-faq.mjs（示范园，真的 Gemini，手动或 ask-me 分支跑）。

## 1.5.7 — 2026-12-31
- 新通知 rainNew「收雨量通知」：新填一次雨量（rains 新建）就通知该园经理、管理层、超级管理员，每个园各一条（Bryan 选的）；改数字、照片接上、删除不再通知。点开：管理系统到天气页那一天，工作 app 打开那个园当天的记录。
- 职位设定和「我的通知」各多一行，一开始都是「收到」。5 个新的字，11 种语言。
- 修正：设定 > 通知 的职位名往下滑时被顶栏盖住。

## 1.5.6 — 2026-12-31
- 雨量记录的权限：填、更改、删除分开三个名单（access/rainLog、rainEdit、rainDel），设定 > 填雨量 一个一个开，一开始只有超级管理员。资料库规则挡住，不只是藏按钮。
- 刚填完 10 分钟内可以改自己填的（用伺服器时间算，可以关掉）。改过、删除都写明谁和时间；删除只是做记号。
- 没有填的日子当作没有雨：每个园从第一次填的那天起算 0 毫米，标明「没有填，当作没有雨」；读数只算在填的那一天。第一次填以前还是用预估；今天没填的先不算。
- 照片和影片上传后由伺服器自己接到雨量记录（rainPhotoLinks，每小时再检查一次）。

## 1.5.5 — 2026-12-31
- 修正：填雨量的照片和影片传不上去（储存规则要读资料库，没有那个帐号权限）。现在伺服器把名单写进每个人的登入凭证（rain），储存规则只看凭证；名单一改就更新，app 会马上换新凭证。

## 1.5.4 — 2026-12-31
- 产量页多了「季节」图：一行一个园地，浅色斜线绑果期、深色采收期，写日期，点一季看数字；i 说明，图下面有图例。
- 分季：绑果那段一定跟接下来的采收算同一季（最多等 180 天），伺服器多存每个园地每天的绑果和采收数（seasonDays）。
- 新的「天气」页（Open-Meteo，量的、估的、预报分开写明，可导出）和「填雨量」（超级管理员一个一个打开）。
- 拍照认树编号（没有信号也能用，超级管理员一个一个打开）。

## 1.5.3 — 2026-12-31
- 修正：浏览器自己把页面变暗（Chrome 自动深色）时，产量图的数字变黑、格线不见。现在 app 告诉浏览器不要改它的颜色（color-scheme: only light，Dark Reader 也锁住）；深色请用 app 自己的深色外观。

## 1.5.2 — 2026-12-31
- 产量页：选几年到几年（近 3 年、近 5 年、全部年份），按季、按园地筛选；柱状图、线图、圆饼图，每个人选的图会记住；年份按绑果或采收那天算，选一季就整季一起看；点一年看那年的园地、区块和树。

## 1.5.1 — 2026-12-31
- 地图上面那排园地可以按住拖动排顺序，顺序跟着每个人的帐号（所有装置一样，别人不受影响），新园地排最后；轻轻横滑照样滚动，点一下照样选园地。

## 1.0.0 — 2026-12-14
- 第一个正式版本：短信登录、两个 App、地图、工作、问题、审核、产量、测量、仓库、公告、手机通知。
- 数据库权限规则（firestore.rules、storage.rules）和索引；后台功能：加人、改人、删人、手机通知。
- 修正：没有资料变动时，角色权限和设定页面是空的；工作开始/结束后页面不更新。

## 0.3.0 — 2026-12-14
- 全新的界面：侧边菜单、手机底部按钮、深色模式；登录页（手机号码 + 短信验证码，可换语言）。
- 管理 App 4 种语言，工人 App 11 种语言。
- 工作（按树、按区、自定类型）、地图（画区、红色问题树）、树的资料、收成报告、排名。
- 问题回报、核对名单、仓库、测量、公告、人员和权限、登录记录、操作记录、离线工作。

## 0.2.0 — 2026-12-14
- 管理 App 加了：地图（一次看一个园）、树的名单、批量改品种和种植日期、缺位置名单、导入树的 GPS Excel、设定（品种名单、语言）。
- 导入照你现在的 Excel 格式读：一页可以有几个园并排，经纬度是文字也可以。
- 缺位置名单：没有经纬度的树，和好几棵在同一个点的树。可以按「用我现在的位置」补。
- 还没连 Firebase 时，资料只存在这个浏览器（示范模式）。

## 0.1.0 — 2026-12-14
- 两个 App 的骨架：/management（管理层、Super Admin）和 /workers（经理、工人）。
- 手机号码 + 短信验证码登录（Twilio Verify），只有登记过的号码可以进。
- 地图：免费图层（卫星、标准、街道、地形），每棵树一个小树图标，绿色没问题，红色有问题，可以只看红色。
- 还没连 Firebase 时是示范模式，用示范的树。
