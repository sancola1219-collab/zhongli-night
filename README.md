# 桃園風雲：中壢之夜

用真實中壢區地圖做的開放世界遊戲，直接在瀏覽器裡玩，不用安裝。

**線上玩：** https://sancola1219-collab.github.io/zhongli-night/

（第一次載入要下載約 75 MB 的地圖與人物模型，請稍等一下。建議用電腦版 Chrome 或 Edge。）

## 遊戲內容

- **真實的中壢區**：道路、建築、店家、公車站牌都來自 OpenStreetMap。可以走到中壢車站、中壢分局、天晟醫院、SOGO、仁海宮、中壢觀光夜市、中原大學、中央大學等地方。
- **五位主角**：開場選角色、自己取名字，有三個存檔格。
- **任務與導航**：接任務後會沿著真實道路帶路，畫面上方有轉彎提示，地上有方向箭頭。按 M 開大地圖，點一下就能設導航點。
- **日常生活**：會肚子餓、想睡、需要洗澡；可以住旅館、租房、打工、搭公車、叫計程車、買彩券、拜拜。
- **能走進去的地方**：店面都有完整擺設，也有民宅客廳、大樓大廳；搭電梯可以上頂樓。
- **路人**：每個人有自己的個性和心情，對話是隨機的；有人打人、開槍會打 110 報警，警察要從分局出動才會到。
- **第一人稱視角**：按 V 切換，右鍵瞄準、左鍵開槍。

## 操作

| 按鍵 | 功能 |
|---|---|
| W A S D | 移動／開車 |
| 滑鼠（或方向鍵） | 轉視角 |
| Shift | 奔跑 |
| 空白鍵 | 跳躍／手煞車 |
| 滑鼠左鍵 / J | 攻擊、開槍 |
| 滑鼠右鍵 | 舉槍瞄準 |
| 1–6 / Q / 滾輪 | 切換武器 |
| F | 上下車（可以搶車） |
| E | 交談、商店、點餐、接任務、搭電梯 |
| V | 第一人稱／第三人稱 |
| M | 大地圖 |
| T | 叫計程車 |
| Z | 睡覺 |
| O | 開關陰影（卡頓時關掉） |
| P / Esc | 暫停、存檔 |

## 在自己電腦上玩

需要先安裝 [Node.js](https://nodejs.org)。下載這個專案後，雙擊 `啟動遊戲.bat`，會自動用瀏覽器打開遊戲。

也可以在專案資料夾打 `node serve.js --open`。請不要直接雙擊 `index.html`，那樣人物模型載入不了。

## 檔案說明

- `index.html`：遊戲主頁。
- `js/`：遊戲程式。`city.js` 和 `cityb.js` 是真實地圖與城市產生器，`places.js` 是地標，`missions.js` 是任務，`nav.js` 是導航，`life.js` 是日常生活，`talk.js` 是路人對話，`fpview.js` 是第一人稱，`chars.js` 是選角色與存檔。
- `assets/map/zhongli.js`：從 OpenStreetMap 轉出來的中壢區地圖資料。
- `assets/people/`、`assets/anim.json`：人物模型與動作。
- `tools/`：下載與轉換地圖資料的工具，包括 `osm_fetch.js`、`osm2game.js`，以及補上 OpenStreetMap 沒畫到的建築用的 `fillblocks.js`。

## 資料來源與授權

- **地圖資料**：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors，依 [ODbL](https://opendatacommons.org/licenses/odbl/) 授權。`assets/map/zhongli.js` 是由 OpenStreetMap 資料轉換而來的衍生資料庫，同樣以 ODbL 提供。OpenStreetMap 沒有畫到建築的街區，是由 `tools/fillblocks.js` 沿著道路推測補上的，並非真實建築。
- **人物模型與動作**：[Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox)，MIT 授權，詳見 `assets/來源與授權.txt`。
- **3D 引擎**：[three.js](https://threejs.org)（MIT 授權）與 fflate（MIT 授權），放在 `lib/`。
- 地名、路名、店名來自真實地圖資料；遊戲中的人物、任務、幫派、犯罪情節都是虛構的，與真實人物、店家、機關無關。
