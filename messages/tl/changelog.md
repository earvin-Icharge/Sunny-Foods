## 0.13.4 — 2026-12-18
- Settings > Mga user at team: puwede na ngayong bigyan ng boss ang isang staff login ng "Bagong pansamantalang password" sa page ng taong iyon, gaya ng sa mga agent. Isang beses lang lalabas ang bagong password sa screen niya; hindi na gagana ang luma, at kailangang pumili ng bagong password ang tao sa susunod na login. Gamitin ito para sa mga login na walang mailbox ang address (halimbawa ang mga warehouse login). Hindi ito lumalabas sa sariling login ng boss o sa ibang boss login: gamitin doon ang "Magpadala ng password reset".

## 0.13.3 — 2026-12-18
- Mga produkto (staff app): ang mga produktong may parehong pangalan pero magkaiba ang timbang ay nasa iisang card na ngayon, na may iisang larawan at "2 laki". May sariling linya ang bawat laki (timbang, presyo, stock, VAT); pindutin ang linya para buksan ang laking iyon. Sa page ng produkto, ang "Mga laki" sa itaas ay nagpapalit ng laki sa iisang window. May sariling presyo, stock at larawan pa rin ang bawat laki.

## 0.13.2 — 2026-12-18
- Shop: ang mga produktong may parehong pangalan pero magkaiba ang timbang (halimbawa Wagyu-Style Cubes 500 g at 1 kg) ay nasa iisang card na ngayon, na may iisang larawan. Nakasulat sa card kung ilang laki ang mayroon at ang pinakamababang presyo ("Mula …"). Buksan ito, pindutin ang laki sa ilalim ng "Pumili ng laki" (ang pinakamaliit ang unang napili), at pindutin ang "Idagdag sa cart". May sariling presyo, stock at code pa rin ang bawat laki. Nasa shop ito ng customer, sa shop bago mag-login, at sa New order at Products ng agent.

## 0.13.1 — 2026-12-18
- Stock in: bagong pagpipilian na "Handa nang pack" para sa mga pack na naka-pack na (na-pack nang mano-mano bago ang app, o binili nang naka-pack). Piliin ang produkto, i-type ang "Mga pack na natanggap" (buong pack), ang batch no. at ang mga petsa, at i-save. Agad na mabibilang ang mga pack, walang approval, at hindi magbabago ang stock ng packaging. Ang mga pack na gawa sa hilaw na karne ay ginagawa pa rin sa Mag-pack ng karne. Magagamit ito ng bodega, office at boss.

## 0.13.0 — 2026-12-18
- Mag-pack ng karne: bagong tab sa Stock, para sa bodega, office at boss. Pumili ng hilaw na batch, ang timbang na kinuha, ang produktong gagawin (galing sa produkto ang timbang ng bawat pack) at ang dami ng pack; ipinapakita ng screen ang "Hanggang N pack ang kasya", ang sayang at ang "Balik sa hilaw na stock". Nakalista ang packaging ng bawat pack (halimbawa vacuum bag, label, sticker) kasama ang nasa stock, at hindi mapipindot ang "I-save ang pag-pack" habang kulang ang anumang packaging. Isang save lang: ibabawas ang karne sa hilaw na batch, ibabawas ang packaging sa stock, at gagawa ng bagong batch ng mga pack na may batch no. at "Expiry date ng mga pack" (ang bodega ang nagta-type; walang default). Nakalista sa "Mga huling pag-pack" ang bawat pag-pack at ang packaging nito.
- Hilaw na karne at sauce: tumatanggap na ngayon ang "Stock in" ng hilaw na karne at sauce ayon sa timbang sa kg ("Timbang na natanggap (kg)"), at ng mga packaging material. Hindi na ini-stock in ang mga pack ng karne at sauce: ginagawa ang mga ito sa Mag-pack ng karne, kasama ang packaging.
- Presyo ng hilaw na karne: ang boss lang ang nagta-type at nakakakita ng "Presyo kada kg (ikaw lang ang nakakakita)", sa Stock in at sa page ng Mga batch ("I-save ang presyo"). Sa boss lang din ipinapakita ang halaga ng hilaw na stock sa mga report.
- Page ng Stock: tatlong bahagi, hilaw na karne at sauce sa kg, "Naka-pack na karne at sauce" sa pack at kg, at packaging na may column na "Nagamit ngayon".
- Mga produkto: nakalista sa bagong page na "Hilaw na karne at sauce" ang mga hilaw na item. Sa isang produkto, ikinakabit ng "Galing sa (hilaw na karne o sauce)" ang produkto sa hilaw na item nito, at may dalawang bahagi ang packaging recipe: "Kapag pina-pack ang karne" (ginagamit sa Mag-pack ng karne) at "Kapag pina-pack ang order" (ginagamit sa "Markahang Na-pack", halimbawa karton o ice pack). Nasa unang bahagi na ngayon ang mga dating recipe.
- Puwede na ring gamitin ng office staff ang Mag-pack ng karne, Stock in at I-adjust; naghihintay pa rin sa boss ang malalaking adjustment.

## 0.12.0 — 2026-12-18
- Custom na packaging: puwede na ngayong gawin ang packaging ayon sa hiling ng customer, sa staff app, ng boss at ng office staff. Walang dagdag na bayad: hindi nagbabago ang presyo.
- Karaniwang packaging ng customer: sa page ng customer, itinatakda ng bagong bahaging "Karaniwang packaging" ang packaging ng isang produkto para sa customer na ito (pumili ng produkto, tapos "Baguhin ang packaging"). May dami ang bawat materyal para sa ilang pack, halimbawa 1 malaking vacuum bag bawat pack, o 1 carton box bawat 20 pack, at may talang "Paano i-pack". Gagamitin ito sa bawat bagong order ng customer na ito. Ibinabalik ng "Ibalik sa standard" ang sariling packaging recipe ng produkto.
- Para sa order na ito lang: sa page ng order, ipinapakita ng bagong bahaging "Packaging" kung saan ipa-pack ang bawat produkto, kasama ang dami para sa inorder, at binabago ng "Baguhin ang packaging" ito para sa order na ito lang, hanggang magsimula ang packing. Ibinabalik ito ng "Ibalik sa karaniwan".
- Mga marka: "Standard", "Packaging ng customer" o "Binago · Para sa order na ito lang", kasama kung sino ang nagbago at sino ang nag-apruba.
- Inaaprubahan ng boss: naghihintay sa boss ang pagbabagong ginawa ng office staff; sinasabihan siya at nagpapasya siya gamit ang "Aprubahan" o "Tanggihan" (sa page ng order o customer, o mula sa "Mga pagbabago sa packaging na aaprubahan" sa home page). Agad na gumagana ang sariling pagbabago ng boss. Habang naghihintay ang pagbabago, nakikita ng bodega ang "Hinihintay pa ng boss ang packaging — huwag munang i-pack" at hindi masisimulan ang packing ng order.
- Packing: kinokopya ng "Simulan ang packing" ang packaging sa order. Ipinapakita ng packing screen ang markang "Binago" at ang talang "Paano i-pack". Kinukuha na ngayon ng "Markahang Na-pack" ang stock ng packaging mula sa listahang na-tsek, kaya hindi na nababago ng recipe na binago pagkatapos magsimula ang packing ang kinukuha sa stock.
- Naayos: hindi ma-pack nang 0 ang produktong may packaging recipe (hindi ma-mark na packed ang order).

## 0.11.2 — 2026-12-18
- Isang beses lang nase-save: may sariling susi na ngayon ang bawat pag-save, at isang beses lang sine-save ng server ang parehong susi. Kapag dalawang beses dumating sa server ang parehong pag-save (mahinang koneksyon, pangalawang pindot), isang beses lang itong nase-save. Totoo ito sa tatlong app, para sa mga order, bayad, patunay ng bayad, pagpasok ng stock, pag-adjust ng stock, address at lahat ng iba pang pag-save.
- Mahinang koneksyon: kapag walang sagot ang pag-save dahil naputol ang koneksyon, nananatili ang page kung ano ito, kasama ang lahat ng na-type, at ipinapakita ang "Walang internet connection. Subukan ulit." Pindutin ulit ang button: kung na-save na pala ang unang subok, hindi na ito ise-save nang pangalawang beses. Dati, nagpapakita ang staff app ng page ng error at nawawala ang na-type.

## 0.11.1 — 2026-12-17
- Dobleng pindot: sinuri ang bawat button at form na nagse-save laban sa dobleng pindot, sa tatlong app. Walang nangyayari sa pangalawang pindot habang may sine-save: isang beses lang itong nase-save.
- Anim na button na napipindot pa nang pangalawang beses ang naka-off na ngayon habang gumagana: "I-undo" sa mensaheng "na-save", "Ipadala ang reset link" at "Ipadala ulit ang code" sa mga login page, "I-apply" para sa voucher code (isang subok ang bilang ng isang pindot), at "Gawing default" at "Alisin" para sa address sa order app.
- Kahon ng kumpirmasyon: nananatili itong bukas, naka-off ang mga button nito, hanggang matapos ang pag-save. Dati, sa phone, ang dobleng pindot sa pagkumpirma ay puwedeng magbukas ng ibang page sa ilalim ng kahon.
- Order app: nananatiling naka-off ang "Mag-order" hanggang sa magbukas ang page ng bagong order.

## 0.11.0 — 2026-12-17
- Mga litrato ng produkto: puwede nang magtabi ng ilang litrato ang isang produkto. Sa page ng produkto (staff app, Produkto), ipinapakita ng bagong bahaging "Mga litrato ng produkto" ang lahat ng litratong naka-save para sa produkto. Ang may markang "Ginagamit" ang nakikita ng mga customer at staff.
- Ang "Magdagdag ng litrato" ay nagse-save ng bagong litrato at agad itong ginagamit. Hindi binubura ang mga naunang litrato: nakatabi pa rin, at maibabalik ang alinman gamit ang "Gamitin ang litratong ito". Nasa history ng mga pagbabago ng produkto ang bawat pagbabago at puwedeng i-undo.
- Puwedeng JPG, PNG o WebP ang litrato, hanggang 10 MB, at puwedeng piliin mula sa gallery ng telepono. Ang Owner at Office ang puwedeng magdagdag at pumili ng litrato; puwedeng tumingin ang Warehouse.
- Inayos: ang order na ₱0 ang kabuuan ng mga binabayarang produkto (halimbawa, isang produktong ₱0 ang presyo lang) ay minsang tinatanggihan na may mensaheng "May nangyaring mali". Kinukuwenta na ito ngayon gaya ng ibang order.

## 0.10.3 — 2026-12-17
- Timbang ng pack sa lahat ng lugar: kahit saan nakasulat ang pangalan ng produkto, kasunod na nito ang timbang ng pack (halimbawa "Rib Eye Steak · 1 kg"). Idinagdag sa bersyong ito, staff app: home page ("Mababa ang stock" at "Mga batch na malapit nang ma-expire"), Stock (mga pagbabagong naghihintay ng approval, Mga batch, Galaw ng stock, Stock count), pamagat ng page ng produkto, libreng sauce, Mga report (Ayon sa produkto, Halaga ng stock, Sira / sayang) at ang Excel file nito, Trash at Mga request na magbura, Mga patakaran sa komisyon, buwanang limit sa pagbili ng empleyado, at ang mensahe kapag hindi puwedeng i-order ang produkto. Mga notification: mababa ang stock, batch na malapit nang ma-expire, nagbago ang na-pack na dami. Order app at agent app: ang mensaheng "naidagdag sa cart".
- Report na "Ayon sa produkto": kapag naibenta ang isang produkto sa dalawang timbang ng pack, may sariling hanay ang bawat timbang.
- Inayos: sa notification na "Nagbago ang na-pack na dami", petsa ang lumalabas sa halip na dami ng in-order at dami ng na-pack. Dalawang numero na ang ipinapakita ngayon.

## 0.10.2 — 2026-12-17
- Mga order: makikita na ngayon ang timbang ng pack pagkatapos ng pangalan ng produkto sa bawat linya ng order (halimbawa "Wagyu-Style Cubes · 1 kg"). Staff app: page ng order, listahan ng kukunin, resibo ng delivery, listahan at screen ng packing, listahan ng delivery at ang buod sa Bagong order. Order app: cart, page ng order at resibo. Agent app: cart at page ng order.
- Itinatabi ng order ang timbang ng produkto noong ginawa ang order, gaya ng pangalan at presyo. Kapag binago ang timbang ng produkto sa susunod, hindi nagbabago ang mga lumang order, listahan ng packing o resibo.
- Walang ipinapakitang timbang kapag walang naka-save.

## 0.10.1 — 2026-12-17
- Mga produkto: makikita na ngayon ang timbang ng pack sa tabi ng presyo ng bawat produkto (halimbawa "500 g" o "1 kg"), kaya madaling makilala ang parehong produkto na magkaiba ang laki ng pack at maikumpara ang presyo sa timbang. Staff app: Produkto, Bagong order at I-edit ang order, Stock, Stock in at I-adjust, Presyo, special na presyo at napag-usapang presyo ng customer, Voucher at Patakaran sa komisyon. Agent app: mga kahon ng napag-usapang presyo.
- Dati nang ipinapakita ang timbang sa shop ng customer at ng agent; kapag 1,000 gramo o higit pa ang pack, kilo na ang nakasulat ("1 kg" sa halip na "1000 g").
- Galing ang timbang sa "Timbang ng pack (gramo)" sa page ng produkto. Walang ipinapakitang timbang kapag walang naka-save.

## 0.10.0 — 2026-12-17
- Mga order: puwede nang magbigay ang staff sa opisina ng libreng sauce kasama ng order. Sa page ng order sa staff app, may bagong bahagi na "Libreng sauce" na may dalawang pagpipilian, "Walang sauce" at "Magbigay ng sauce"; kapag magbibigay, i-type kung ilang pakete ng bawat sauce. Nasa form din ng "Bagong order" at "I-edit ang order" ang parehong bahagi. Puwedeng magbigay, magbago o mag-alis ng sauce habang Bago o Nakumpirma ang order.
- Libre ang mga pakete: hindi nagbabago ang total ng order, ang VAT at ang komisyon ng agent. Binibilang ang mga ito mula sa stock ng sauce: naka-reserve agad pagka-save, nasa picking list, at ibinabawas sa stock kapag na-pack ang order. Ipinapakita ng bahagi ang available na stock ng bawat sauce at nagbababala kapag mas mataas ang na-type na bilang.
- Nakikita ng customer at ng agent ang libreng sauce sa order; staff sa opisina lang ang puwedeng magbigay. Mga produkto → Mga kategorya: ang Owner ang pumipili kung aling kategorya ang puwedeng ibigay nang libre, gamit ang kahong "Libreng sauce" (naka-tick na para sa Sauces).

## 0.9.9 — 2026-12-17
- Master Control: hindi na mababago ng taong binigyan ng Master Control ang sarili niyang access. Text na lang ang mga level at ang mga switch ng nakatagong field ng access na hawak niya, na may paliwanag; ang Owner lang ang makakapagbago nito. Dati, kaya niyang itaas ang mga level ng sarili niyang access. Mababago pa rin niya ang ibang access, at walang limitasyon ang Owner.
- History ng pagbabago: walang button na "Ibalik sa dati" para sa mga pagbabago sa sariling access. Settings → Users: sa sarili niyang page, ang parehong paliwanag ang makikita sa halip na mga kahon ng personal na access.

## 0.9.8 — 2026-12-17
- Mga agent na hindi aktibo: kapag ginawang Hindi aktibo ng boss ang isang agent, agad na sarado ang agent app para sa agent na iyon. Pagkatapos mag-log in, bawat page ay nagpapakita lang ng "Sarado na ang agent portal" at wala nang iba. Dati, nakikita pa ng agent na hindi aktibo ang mga page niya pero wala siyang mababago. Kapag ibinalik sa Aktibo, agad na magbubukas ulit ang agent app.
- Staff app: sinasabi na ito ng form ng agent sa ilalim ng Status.

## 0.9.7 — 2026-12-17
- Mga nag-resign na agent: pagkalipas ng huling araw ng trabaho, sarado na agad ang agent app para sa agent na iyon. Pagka-log in, "Sarado na ang agent portal" lang ang makikita sa bawat page. Dati, 60 araw pang nakikita ng nag-resign na agent ang mga statement at payout. Walang pagbabago sa mismong huling araw ng trabaho.
- Staff app: sinasabi na ito sa kahon ng pag-resign ng agent. Sa Settings → General, tinanggal ang kahon para sa ilang araw na read-only ang nag-resign na agent dahil hindi na ito ginagamit.

## 0.9.6 — 2026-12-16
- Agent app: napag-usapang presyo. Kapag nagdadagdag ng customer, puwedeng i-type ng agent ang presyong napagkasunduan nila ng customer para sa bawat produkto. Para sa mga customer na mayroon na siya, ganoon din ang bagong button na "Napag-usapang presyo" sa Mga customer ko. Naghihintay ng apruba ang bawat presyo; hanggang doon, ang presyong nakikita ang gagamitin.
- Staff app: inaaprubahan ng boss ang mga napag-usapang presyo sa page ng customer: aprubahan ang bawat isa, mag-type ng ibang presyo, tanggihan, o aprubahan lahat. Ang aprubadong presyo ang magiging special na presyo ng customer. Nakikita ng ibang staff ang mga naghihintay na presyo pero hindi nila ito mapagpapasyahan, at ang bagong customer na may napag-usapang presyo ay boss lang ang makakapag-apruba. Ipinapakita ng Home at ng listahan ng Customers kapag may presyong naghihintay.
- Sinasabihan ang agent kapag napagpasyahan na ang mga presyo niya, at nakikita niya ang "aprubado" o "hindi naaprubahan" sa tabi ng bawat produkto.

## 0.9.5 — 2026-12-16
- Notification bell: lumalabas na agad ang bagong notification. Dati, hindi nagsisimula ang live na koneksyon ng bell sa bagong bukas na page, kaya hanggang 30 segundo bago lumabas ang notification. Agad na ring nagre-refresh ang listahan ng order sa staff app kapag may bagong order.
- Boss sa agent app o order app: nase-save na ulit ang piniling wika at ang "mag-set ng bagong password" (tumigil ito sa 0.9.2; hindi apektado ang staff app).
- Master Control → View as: ang mensahe kapag wala pang taong may ganoong role ay nasa napiling wika na.

## 0.9.4 — 2026-12-16
- English: ang "Role" ay "Access" na sa lahat ng lugar (Users, Sign-up requests, Master Control, history ng pagbabago, Trash, mga mensahe). Sa English na Master Control, ang mga tab ay "Access levels" (ang grid) at "Access" (ang listahan) na. Walang pagbabago sa Tagalog.

## 0.9.3 — 2026-12-16
- Chinese (简体 at 繁體): ang salita para sa role ay 权限 / 權限 ("access") na sa lahat ng lugar, sa halip na 角色. Sa Master Control, ang grid ng mga access level ay 权限级别 / 權限級別 na, para magkaiba ang dalawang tab. Walang pagbabago sa English at Tagalog.

## 0.9.2 — 2026-12-16
- Agent app: bagong page na "Produkto" sa menu. Bawat produkto kasama ang stock na mayroon ngayon at ang regular na presyo, para masabi ng agent sa mga customer kung ano ang available. Kusang nag-a-update ang stock. Para mag-order, gamitin pa rin ang Bagong order.
- Staff app: tinanggal na ang role na "Admin" (walang gumagamit nito). Puwede pa ring bigyan ng Owner ang isang tao ng Master Control sa Master Control → access ng taong iyon. Hindi mababago ng taong iyon ang account ng Owner, hindi siya makakagawa ng bagong Owner, at hindi niya mababago ang sarili niyang role o access.
- Ang role na "Office / sales staff" ay "Staff sa opisina" na ngayon. Pareho pa rin ang access nito.
- Lahat ng app: ang mga pangalan ng sariling role ng app (May-ari, Staff sa opisina, Warehouse, HR …) ay nasa napiling wika na. Ang pangalan ng role na tinype ng boss mismo ay nananatili.

## 0.9.1 — 2026-12-15
- Staff app, Settings → Ano'ng bago: ang mga tala ng update ay nasa napiling wika na (English, 简体中文, 繁體中文, Tagalog), pati ang mga lumang version.

## 0.9.0 — 2026-12-15
- Staff app, HR: bagong "Pag-apruba ng sahod". Gumagawa ang HR ng listahan para sa isang buwan (mga buwanang sahod) o para sa isang linggo (mga arawang sahod, Lunes hanggang Linggo), tina-type ang mga araw na pumasok ng bawat arawan (kalahating araw = .5), at ipinapadala ito sa boss. Ipinapakita ng app ang rate × araw at ang kabuuan.
- Sinasabihan ang boss at binubuksan niya ang listahan: Aprubahan, o Ibalik na may tala kung ano ang aayusin. Naka-lock ang listahang naipadala o naaprubahan na. Pagkatapos magbayad, minamarkahan ito ng HR na naibigay kasama ang petsa ng bayad; sinasabihan ang boss. HR at boss lang ang nakakakita nito.
- Lahat ng app sa Chinese o Tagalog: ang pamagat ng page sa tab ng browser, ang mensahe kapag hindi tinanggap ang pag-save, ang kasaysayan ng pagbabago (pangalan ng field, oo/hindi, "System"), ang link na "Bumalik", ang oras (Chinese: 18:05) at ang mga lugar na imbakan ay sumusunod na sa napiling wika.

## 0.8.3 — 2026-12-15
- Lahat ng app: ang mga notification (ang bell at ang alert sa phone) ay nasa sariling wika na ng bawat tao (English, 简体中文, 繁體中文, Tagalog), pati ang mga natanggap na. Naisalin na rin ang mga salita ng status ng order.
- Staff app, HR sa computer: ang mga bahagi ng HR (Mga empleyado, Attendance, Mga leave, Mga disciplinary record, Sahod at gobyerno, Check-in ng mga agent) ay nasa kaliwang menu na sa ilalim ng HR. Sa phone, nananatili silang mga button sa itaas.

## 0.8.2 — 2026-12-15
- Staff app, page ng agent: bagong button na "Bagong pansamantalang password" para sa agent na may login. Isang beses lang lumalabas ang password sa screen ng boss; kailangang pumili ng bagong password ang agent sa susunod na login. Hindi na gagana ang lumang password.
- Mas madaling basahin at i-type ang mga pansamantalang password ng bagong login ng agent at staff: "Sf-" at 10 maliliit na letra at numero, walang magkakamukhang character.

## 0.8.1 — 2026-12-15
- Staff app: ang mga tanong na "Sigurado ka ba?" (i-suspend o tanggihan ang customer, palitan ang agent, alisin ang login, i-archive ang voucher, i-deactivate ang user, ibalik ang isang pagbabago) ay bumubukas na sa sariling kahon ng app sa halip na sa browser, kaya gumagana na rin sa loob ng Android app.

## 0.8.0 — 2026-12-15
- Agent app: puwede nang magdagdag ng bagong customer ang mga agent (Mga customer ko → Magdagdag ng customer). Hinihintay ng customer na aprubahan ito ng Sunny Foods at itakda ang payment terms at mga presyo; pagkatapos noon, puwede nang mag-order ang agent para dito. Sinasabihan ang opisina sa bawat bagong customer.
- Agent app: puwede nang baguhin ng mga agent ang contact details ng sarili nilang mga customer (pangalan, contact person, phone, email, at ang address kapag pinapayagan). Ang payment terms, mga presyo at status ay nananatili sa Sunny Foods.
- Agent app, Bagong order: ipinapakita ng bawat produkto ang stock na available ngayon (stock sa warehouse bawas ang hawak ng mga bukas na order, ina-update bawat 30 segundo) at ang regular na presyo.
- Agent app: inalis ang "Ranking ngayong buwan" sa home page (pati ang switch nito sa Master Control).
- Lahat ng app: hindi na nabubura ang form kapag hindi tinanggap ang pag-save; nananatili ang na-type.
- Lahat ng app: ang bagong login na ginawa ng staff ay kailangang magtakda muna ng bagong password bago magbukas ang iba.
- Staff app, Magdagdag ng agent: hindi na kapareho ng sa ibang agent ang referral code na galing sa pangalan (nagdadagdag ito ng -2, -3).
- Staff app, Settings → Pangkalahatang settings: gumagana na ulit ang pag-save kapag walang laman ang "Libreng delivery kapag lampas".

## 0.7.1 — 2026-12-15
- Check-in ng agent: mas eksakto na ang na-save na lokasyon. Naghihintay ang app nang ilang segundo para sa GPS ng phone sa halip na i-save ang una at magaspang na sagot. Para sa pinakamagandang resulta, gumamit ng phone na naka-on ang Location (GPS).

## 0.7.0 — 2026-12-15
- Agent app: bagong button na Mag-check in / Mag-check out sa home page. Bawat pindot ay nagse-save ng oras at ng lokasyon ng phone. Ang boss at HR lang ang nakakakita nito (staff app: HR → Check-in ng mga agent, may link sa mapa para sa bawat lugar).
- Gumagana na rin ang login ng boss sa agent app at sa order app. Pinipili muna ng boss ang sarili niyang agent record at sarili niyang customer record sa staff app ("Ako ang agent na ito" / "Gamitin ang boss login ko para sa customer na ito"); sa mga app na iyon, gumagana siya bilang agent o customer na iyon, na may totoong mga order.
- Privacy text: bagong talata tungkol sa lokasyon ng check-in ng agent.

## 0.6.0 — 2026-12-15
- Bagong bahagi na HR sa staff app, para sa HR at boss lang: listahan ng empleyado, attendance (time in / time out bawat araw, Excel file bawat buwan), mga leave kasama ang natitirang service incentive leave, mga disciplinary record na may pirmadong kopya (litrato o PDF), kasaysayan ng sahod, at mga halaga sa gobyerno (SSS, PhilHealth, Pag-IBIG, withholding tax, mga utang sa gobyerno, 13th month pay).
- Bagong role na "HR". Ang boss lang ang puwedeng magbigay nito. Ang ibang staff, kasama ang Admin, ay hindi makakabukas ng HR o makakakita ng kasaysayan nito.
- Ang taong may HR account ay hindi makakakita o makakapagbago ng sarili niyang sahod, mga halaga sa gobyerno o disciplinary record; ang boss lang ang puwede.

## 0.5.2 — 2026-12-15
- Staff app: puwedeng payagan ang isang email address sa labas na magkaroon ng staff account kapag hiniling ng boss (halimbawa, boss na ang mailbox ay nasa kapatid na kompanya). Ang iba ay kailangan pa rin ng @sunnyfoods.com.ph na email.

## 0.5.1 — 2026-12-07
- Staff app: @sunnyfoods.com.ph na email lang ang puwedeng mag-sign up o mabigyan ng staff account. Puwede pa ring gumamit ng kahit anong email ang mga agent at customer.

## 0.5.0 — 2026-12-03
- Mga produkto: piliin ang "May VAT" o "Walang VAT" sa tabi mismo ng presyo. Ipinapakita ng screen kung magkano ang babayaran ng customer at ang VAT na kasama roon.
- Mga delivery: pumili ng staff driver o i-type ang inupahang driver (pangalan, mobile, sasakyan, plate number). Hindi maipapadala ang order nang walang pangalan, mobile at plate ng driver.
- Nakikita ng mga customer ang pangalan, mobile, sasakyan at plate number ng driver kapag naipadala na ang order. Nakalagay rin ang driver sa naka-print na resibo.

## 0.4.0 — 2026-12-01
- Kulang na packing: kapag mas kaunti ang naipadalang pack kaysa sa in-order, ang bill at ang delivery receipt ay sumusunod na sa na-pack. Sinasabihan ang boss at ang customer.
- Cut-off ng order: ang mga customer at agent na mag-o-order pagkatapos ng cut-off (12:00 tanghali) ay may isang araw pang dagdag bago ang delivery. Baguhin ito sa Settings → Pangkalahatang settings.
- Puwede nang iabot ng warehouse ang mga pickup order. Ang opisina pa rin ang nagtatala ng bayad.
- Paalala kapag hindi pa nakukumpirma ang bagong order pagkatapos ng 30 minuto.
- Patakarang "Magbayad muna" para sa bank transfer / GCash / Maya na order na mas mababa sa ₱5,000: walang packing, pagpapadala o pag-abot hangga't hindi pa nave-verify ang bayad. Baguhin ang halaga sa Settings → Pangkalahatang settings.
- Sinasabihan ang boss kapag may bagong credit order mula sa customer na may overdue na bill.

## 0.3.0 — 2026-12-01
- Bagong page na "Kunin ang Android app" (may link sa bawat login page at sa Settings): i-download ang Staff, Order o Agent app, kasama ang version at mga hakbang sa pag-install. Sa loob ng app, ipinapakita nito kapag may mas bagong version na.
- Mga bagong icon ng app na may araw ng Sunny Foods (mga label na STAFF, ORDER at AGENT).

## 0.2.0 — 2026-11-26
- Puwede nang mag-log in ang mga customer gamit ang Google, Facebook, mobile number (text code) o email (code), walang password. Isang beses lang pupunan ng bagong customer ang detalye ng negosyo.
- Puwede nang mag-sign up mismo ang staff at mga agent sa kanilang app. Kinukumpirma nila ang email gamit ang 6 na digit na code at hinihintay ang pag-apruba ng boss.
- Bagong page na "Mga sign-up request" para sa boss: aprubahan (piliin ang role) o tanggihan.

## 0.1.0 — 2026-11-25
- Unang buong build ng Sunny Foods app: Staff app, ordering portal ng customer at Agent portal.
- Mga order, checklist sa packing, mga delivery, mga bayad, stock ayon sa batch (unang mag-e-expire, unang lalabas).
- Presyo bawat customer, presyo para sa empleyado, mga voucher, komisyon at payout ng agent.
- Master Control para sa access, Trash na may restore, kasaysayan ng pagbabago, 4 na wika.
