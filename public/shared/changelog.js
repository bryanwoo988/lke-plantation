// What changed in each version, in the management app's 4 languages (the version page and the "what's new" pop-up read this).
window.CHANGELOG = [
  {v: '1.1.8', date: '2026-12-15', items: {
    'zh-Hans': ['新权限「导入树资料」：可以在 人员 → 打开某个人 → 权限，单独决定谁可以整批导入树资料，不影响他编辑树。管理层默认可以。', '手机上：搜索框的放大镜不会再盖住字；人员名单改成一行一个人，角色完整显示。'],
    'zh-Hant': ['新權限「導入樹資料」：可以在 人員 → 打開某個人 → 權限，單獨決定誰可以整批導入樹資料，不影響他編輯樹。管理層默認可以。', '手機上：搜索框的放大鏡不會再蓋住字；人員名單改成一行一個人，角色完整顯示。'],
    en: ['New permission "Import tree list": in People → open a person → Permissions you can decide who may import the whole tree list, without changing tree editing. Management has it by default.', 'On phones: the search icon no longer covers the text; the people list shows one person per row with the full role.'],
    ms: ['Kebenaran baharu "Import senarai pokok": di Orang → buka seseorang → Kebenaran, tetapkan siapa boleh import seluruh senarai pokok tanpa menjejaskan sunting pokok. Pengurusan ada secara lalai.', 'Di telefon: ikon carian tidak lagi menutup teks; senarai orang tunjuk seorang sebaris dengan peranan penuh.'],
  }},
  {v: '1.1.7', date: '2026-12-15', items: {
    'zh-Hans': ['导入树资料：手机上园地名称会完整显示（代号和名称放在同一格）；读完 Excel 后会自动滑到黄色提示，不会被上面挡住。'],
    'zh-Hant': ['導入樹資料：手機上園地名稱會完整顯示（代號和名稱放在同一格）；讀完 Excel 後會自動滑到黃色提示，不會被上面擋住。'],
    en: ['Tree import: on phones the full site names now show (code and name share one column); after reading the Excel file the page scrolls to the yellow note so it is not hidden under the top bar.'],
    ms: ['Import pokok: di telefon nama tapak kini dipaparkan penuh (kod dan nama dalam satu lajur); selepas baca Excel, halaman skrol ke nota kuning supaya tidak tersorok di bawah bar atas.'],
  }},
  {v: '1.1.6', date: '2026-12-15', items: {
    'zh-Hans': ['导入树资料：读完 Excel 后，最上面会写「还没有存进去」，并有导入按钮；存不进去时会清楚显示，不会说成功。', '铃铛、头像、语言选单：再按一次会收起来，按外面也会收起来。', '地图右上角的区块按钮：再按一次会收起来；手机上按地图也会收起来。', '地图上方的地区按钮移到第二行，不再被「卫星图」挡住。'],
    'zh-Hant': ['導入樹資料：讀完 Excel 後，最上面會寫「還沒有存進去」，並有導入按鈕；存不進去時會清楚顯示，不會說成功。', '鈴鐺、頭像、語言選單：再按一次會收起來，按外面也會收起來。', '地圖右上角的區塊按鈕：再按一次會收起來；手機上按地圖也會收起來。', '地圖上方的地區按鈕移到第二行，不再被「衛星圖」擋住。'],
    en: ['Tree import: after reading the Excel file, the top says "Not saved yet" with an Import button; if saving fails it says so clearly and never shows success.', 'Bell, profile and language menus: tap again to close, or tap outside.', 'Map blocks button (top right): tap again to close; on phones a tap on the map closes it too.', 'The site buttons on the map moved to a second row, so the map style button no longer covers them.'],
    ms: ['Import pokok: selepas baca Excel, bahagian atas tunjuk "Belum disimpan" dengan butang Import; jika gagal disimpan, ia jelas dan tidak tunjuk berjaya.', 'Menu loceng, profil dan bahasa: tekan lagi untuk tutup, atau tekan di luar.', 'Butang blok peta (atas kanan): tekan lagi untuk tutup; di telefon tekan peta juga menutupnya.', 'Butang tapak di peta dipindah ke baris kedua supaya tidak dilindungi butang jenis peta.'],
  }},
  {v: '1.1.4', date: '2026-12-15', items: {
    'zh-Hans': ['修好：还没有地区时，总览等页面会显示「这一页出了问题」。导入树资料后，地区选择会马上出现。'],
    'zh-Hant': ['修好：還沒有地區時，總覽等頁面會顯示「這一頁出了問題」。導入樹資料後，地區選擇會馬上出現。'],
    en: ['Fixed: with no sites yet, the dashboard and other pages showed "Something went wrong". After importing trees the site picker appears straight away.'],
    ms: ['Dibaiki: tanpa tapak, papan pemuka dan halaman lain menunjukkan ralat. Selepas import pokok, pemilih tapak terus muncul.'],
  }},
  {v: '1.1.3', date: '2026-12-15', items: {
    'zh-Hans': ['手机上地图下面的按钮不会再被底栏挡住。', '还没有树的位置时，地图中间会提示去导入树资料；地图会记住上次看的地方。'],
    'zh-Hant': ['手機上地圖下面的按鈕不會再被底欄擋住。', '還沒有樹的位置時，地圖中間會提示去導入樹資料；地圖會記住上次看的地方。'],
    en: ['On phones the buttons at the bottom of the map are no longer hidden behind the bottom bar.', 'With no tree locations yet, the map shows a note to import the tree list; the map remembers where you last looked.'],
    ms: ['Di telefon, butang di bawah peta tidak lagi tersorok di belakang bar bawah.', 'Jika belum ada lokasi pokok, peta menunjukkan nota untuk import senarai pokok; peta ingat tempat terakhir dilihat.'],
  }},
  {v: '1.1.2', date: '2026-12-15', items: {
    'zh-Hans': ['手机上总览的问候语和日期不会再被挤成一两个字一行。', '右上角头像：中文名字显示第一个字；还没设名字时显示人像。', '超级管理员和管理层可以在「我的资料」自己改名字。', '还没有地区时，地区选择框先不显示。'],
    'zh-Hant': ['手機上總覽的問候語和日期不會再被擠成一兩個字一行。', '右上角頭像：中文名字顯示第一個字；還沒設名字時顯示人像。', '超級管理員和管理層可以在「我的資料」自己改名字。', '還沒有地區時，地區選擇框先不顯示。'],
    en: ['On phones the dashboard greeting and date no longer squeeze into one or two characters per line.', 'Avatar: Chinese names show the first character; a person icon until a name is set.', 'Super Admin and Management can change their own name in My profile.', 'The site picker stays hidden until there are sites.'],
    ms: ['Di telefon, ucapan dan tarikh papan pemuka tidak lagi terhimpit satu dua aksara sebaris.', 'Avatar: nama Cina tunjuk aksara pertama; ikon orang sehingga nama ditetapkan.', 'Super Admin dan Pengurusan boleh tukar nama sendiri di Profil saya.', 'Pemilih tapak disembunyikan sehingga ada tapak.'],
  }},
  {v: '1.1.1', date: '2026-12-15', items: {
    'zh-Hans': ['修好登录：输入验证码后可以正常进入系统。', '登录出错时会说真正的原因，不会再都说没有网络。', '国家码「MY +60」不会再被切掉；打开 App 的画面拿掉了背后的圆圈。'],
    'zh-Hant': ['修好登入：輸入驗證碼後可以正常進入系統。', '登入出錯時會說真正的原因，不會再都說沒有網路。', '國家碼「MY +60」不會再被切掉；打開 App 的畫面拿掉了背後的圓圈。'],
    en: ['Login fixed: entering the SMS code now opens the app.', 'Login errors now say the real reason instead of always "no connection".', 'The country code "MY +60" is no longer cut off; the opening screen no longer has circles behind the logo.'],
    ms: ['Log masuk dibaiki: masukkan kod SMS kini membuka app.', 'Ralat log masuk kini menyatakan sebab sebenar, bukan selalu "tiada sambungan".', 'Kod negara "MY +60" tidak lagi terpotong; skrin pembuka tiada lagi bulatan di belakang logo.'],
  }},
  {v: '1.1.0', date: '2026-12-15', items: {
    'zh-Hans': ['地图：电脑上两指滑动会滚动页面，不会再误缩放；要缩放就两指捏合或按住 Ctrl / ⌘ 滚动。新增锁定按钮，锁定后只能用手拖动。', '总览卡片可以拖到任何位置、拉边改大小；电脑 / iPad 和手机各存一套大小，折叠机打开或合上会自动换。', '10 种外观，语言不再混在一起；页面不会被放大或滑动。', '测量图表重做：可以用手指或鼠标滑动看每天的数值，选 7天 / 30天 / 1年 / 全部，超出正常范围变红。', '语言按钮改成一个地球图标。', '弹出的窗口不再把内容挡住，电脑和 iPad 上更宽。', '新的「导出资料」：测量、树资料（可再导入）、收成、工作、问题树、缺位置的树、仓库、人员，Excel 或 CSV。', '仓库：只要填物品、数量、日期；可以补旧记录和修改；可用 Excel 模板导入；类别、单位和栏位在设定里自己定。', '每个人可以单独开或关权限（例如某个经理可以管仓库，另一个不可以）。'],
    'zh-Hant': ['地圖：電腦上兩指滑動會捲動頁面，不會再誤縮放；要縮放就兩指捏合或按住 Ctrl / ⌘ 捲動。新增鎖定按鈕，鎖定後只能用手拖動。', '總覽卡片可以拖到任何位置、拉邊改大小；電腦 / iPad 和手機各存一套大小，摺疊機打開或合上會自動換。', '10 種外觀，語言不再混在一起；頁面不會被放大或滑動。', '測量圖表重做：可以用手指或滑鼠滑動看每天的數值，選 7天 / 30天 / 1年 / 全部，超出正常範圍變紅。', '語言按鈕改成一個地球圖示。', '彈出的視窗不再把內容擋住，電腦和 iPad 上更寬。', '新的「匯出資料」：測量、樹資料（可再匯入）、收成、工作、問題樹、缺位置的樹、倉庫、人員，Excel 或 CSV。', '倉庫：只要填物品、數量、日期；可以補舊記錄和修改；可用 Excel 範本匯入；類別、單位和欄位在設定裡自己定。', '每個人可以單獨開或關權限（例如某個經理可以管倉庫，另一個不可以）。'],
    en: ['Map: two-finger scrolling on a laptop now scrolls the page instead of zooming; zoom with pinch or Ctrl / ⌘ + scroll. New lock button: when locked the map only moves by dragging.', 'Dashboard cards can be dragged anywhere and resized from their edges; computer / iPad and phone keep their own sizes, and a foldable switches when opened or closed.', '10 looks, no more mixed languages; the page no longer zooms or slides.', 'New measurement charts: slide a finger or the mouse to see each reading, pick 7 days / 30 days / 1 year / all, out-of-range points in red.', 'The language switch is now one globe button.', 'Pop-up windows no longer hide their content and are wider on computers and iPads.', 'New Export data page: measurements, tree list (can be imported back), harvest, work, problem trees, trees without location, store and people, as Excel or CSV.', 'Store: only item, quantity and date are needed; old records can be added and corrected; import from an Excel template; categories, units and fields are set in Settings.', 'Permissions can be turned on or off per person (for example one manager runs the store and another does not).'],
    ms: ['Peta: skrol dua jari pada laptop kini menatal halaman, bukan zum; zum dengan cubit atau Ctrl / ⌘ + skrol. Butang kunci baharu: bila dikunci, peta hanya boleh diseret.', 'Kad papan pemuka boleh diseret ke mana-mana dan diubah saiz dari tepinya; komputer / iPad dan telefon simpan saiz sendiri, dan telefon lipat bertukar bila dibuka atau ditutup.', '10 rupa, bahasa tidak lagi bercampur; halaman tidak lagi zum atau gelongsor.', 'Carta ukuran baharu: leret jari atau tetikus untuk lihat setiap bacaan, pilih 7 hari / 30 hari / 1 tahun / semua, titik luar julat berwarna merah.', 'Tukar bahasa kini satu butang glob.', 'Tetingkap timbul tidak lagi menyembunyikan isinya dan lebih lebar di komputer dan iPad.', 'Halaman Eksport data baharu: ukuran, senarai pokok (boleh diimport semula), tuaian, kerja, pokok bermasalah, pokok tanpa lokasi, stor dan pekerja, sebagai Excel atau CSV.', 'Stor: hanya barang, kuantiti dan tarikh diperlukan; rekod lama boleh ditambah dan dibetulkan; import dari templat Excel; kategori, unit dan medan ditetapkan dalam Tetapan.', 'Kebenaran boleh dihidupkan atau ditutup setiap orang (contohnya seorang pengurus urus stor dan seorang lagi tidak).'],
  }},
  {v: '1.0.0', date: '2026-12-14', items: {
    'zh-Hans': ['第一个正式版本：短信登录、两个 App、地图、工作、问题、审核、产量、测量、仓库、公告、手机通知。', '数据库权限规则：工人只能记录自己的工作，资料由管理层管。'],
    'zh-Hant': ['第一個正式版本：簡訊登入、兩個 App、地圖、工作、問題、審核、產量、測量、倉庫、公告、手機通知。', '資料庫權限規則：工人只能記錄自己的工作，資料由管理層管。'],
    en: ['First full version: SMS login, two apps, map, tasks, problems, reviews, yield, measurements, store, announcements, phone notifications.', 'Database access rules: workers can only record their own work; management looks after the data.'],
    ms: ['Versi penuh pertama: log masuk SMS, dua app, peta, tugas, masalah, semakan, hasil, ukuran, stor, pengumuman, notifikasi telefon.', 'Peraturan akses pangkalan data: pekerja hanya merekod kerja sendiri; pengurusan menjaga data.'],
  }},
  {v: '0.3.0', date: '2026-12-14', items: {
    'zh-Hans': ['全新的界面：侧边菜单、手机底部按钮、深色模式。', '登录页：手机号码 + 短信验证码，右上角可换语言。', '管理 App 4 种语言，工人 App 11 种语言，每个人的语言跟着电话号码保存。', '工作：按树（绑果、收果、修枝、量树）和按区（浇水、除草、施肥、喷药），可以自己加工作类型。', '地图：每棵树一个小树图标，有问题变红；画区、自动把树分进区。', '树的资料：每季收成、树围、照片、记录；以前的季节可以手填。', '报告：收成从年 → 季 → 园 → 区 → 树，平均每棵；工人排名。', '问题回报、核对名单、仓库、测量、公告、人员和权限、登录记录、操作记录。', '没有信号也可以做工，有信号时自动上传。'],
    'zh-Hant': ['全新的介面：側邊選單、手機底部按鈕、深色模式。', '登入頁：手機號碼 + 簡訊驗證碼，右上角可換語言。', '管理 App 4 種語言，工人 App 11 種語言，每個人的語言跟著電話號碼保存。', '工作：按樹（綁果、收果、修枝、量樹）和按區（澆水、除草、施肥、噴藥），可以自己加工作類型。', '地圖：每棵樹一個小樹圖示，有問題變紅；畫區、自動把樹分進區。', '樹的資料：每季收成、樹圍、照片、記錄；以前的季節可以手填。', '報告：收成從年 → 季 → 園 → 區 → 樹，平均每棵；工人排名。', '問題回報、核對名單、倉庫、測量、公告、人員和權限、登入記錄、操作記錄。', '沒有訊號也可以做工，有訊號時自動上傳。'],
    en: ['All-new look: side menu, phone bottom bar, dark mode.', 'Login page: phone number + SMS code, language switch at the top.', 'Management app in 4 languages, workers app in 11; each person\'s language is saved with their number.', 'Work: per tree (tying, harvest, pruning, girth) and per block (watering, weeding, fertilising, spraying); add your own work types.', 'Map: a small tree icon for every tree, red when it has a problem; draw blocks and put trees into blocks automatically.', 'Tree profile: harvest per season, girth, photos, history; past seasons can be filled in by hand.', 'Reports: harvest by year → season → garden → block → tree with average per tree; worker ranking.', 'Problem reports, review list, store, measurements, announcements, people and permissions, login and activity records.', 'Works without signal and uploads when the signal is back.'],
    ms: ['Rupa baharu: menu sisi, butang bawah di telefon, mod gelap.', 'Halaman log masuk: nombor telefon + kod SMS, tukar bahasa di atas.', 'App pengurusan 4 bahasa, app pekerja 11 bahasa; bahasa setiap orang disimpan dengan nombornya.', 'Kerja: ikut pokok (ikat buah, tuai, cantas, ukur lilit) dan ikut blok (siram, rumput, baja, semburan); boleh tambah jenis kerja sendiri.', 'Peta: ikon pokok kecil untuk setiap pokok, merah bila ada masalah; lukis blok dan masukkan pokok ke blok secara automatik.', 'Profil pokok: hasil setiap musim, lilit batang, gambar, sejarah; musim lepas boleh diisi sendiri.', 'Laporan: hasil ikut tahun → musim → kebun → blok → pokok dengan purata sepokok; ranking pekerja.', 'Laporan masalah, senarai semakan, stor, ukuran, pengumuman, orang dan kebenaran, rekod log masuk dan aktiviti.', 'Boleh guna tanpa isyarat dan hantar bila isyarat kembali.'],
  }},
];
