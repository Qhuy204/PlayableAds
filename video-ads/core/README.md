# Cutroom - dựng video quảng cáo local

Chạy từ thư mục gốc của workspace. Cần Python 3.10+, Pillow 10.4+, FFmpeg có libx264,
ffprobe và Node 22+. Font mặc định là Segoe UI Bold trên Windows.

## Dọn sau khi xuất (bắt buộc)

Áp dụng cả khi dựng bằng script riêng, tạo nhiều biến thể hoặc đóng gói skill.

1. Trước khi chạy, ghi nhận dung lượng thư mục job và dung lượng trống. Tách
   nguồn, đầu ra và thư mục tạm duy nhất cho lần chạy này. Dùng
   `TemporaryDirectory` hoặc `mkdtemp` với `finally`; không dùng thư mục có sẵn
   làm vùng tạm. Ghi lại chính xác các file trung gian do lần chạy tạo.
2. Ưu tiên pipe FFmpeg, đọc theo đoạn và dùng chung một bản nguồn. RGB24 tốn
   `width × height × 3 × số frame` byte. Không giải mã cả lô ra đĩa. Nếu cần
   cache, xử lý từng nhóm nhỏ, đóng tiến trình và giải phóng `memmap` sau lần
   đọc cuối. Lưu timecode, crop và lệnh tái tạo thay vì giữ cả kho RGB.
3. Kiểm tra bản xuất ở đường dẫn bàn giao: giải mã hình và tiếng, kiểm tra ZIP
   và mở thử trang duyệt nếu có. Giữ bản gốc, tài sản duy nhất, mã, plan, thông
   tin bản quyền, bản xuất cần giao, các phiên bản đã duyệt và bằng chứng QA
   gọn. Giữ mọi file mà trang duyệt hoặc lần dựng lại cần; không coi tên
   `rushes`, `long`, `cache` hay đuôi file là bằng chứng có thể xóa.
4. Sau QA, dọn **chỉ file tạm tái tạo được do chính lần chạy này tạo**:
   frame thô, đoạn ghép tạm, WAV trung gian, ảnh test dư, bản sao dùng để
   đóng gói, thư mục giải nén kiểm thử và dependency cài riêng để test.
   Không đi qua symlink/junction, không quét xóa theo wildcard hoặc xóa cả
   `dist`. Khi lỗi, giữ log gọn và dữ liệu cần phục hồi; giải phóng phần tạm
   không còn cần. Với dữ liệu cũ, dùng chung, không rõ nguồn hoặc có thay đổi
   bên ngoài, chỉ liệt kê đường dẫn và dung lượng, chờ xác nhận riêng.
5. Kiểm tra lại đầu ra và liên kết sau dọn. Đo dung lượng trước và sau dọn,
   báo số byte đã thu hồi và file lớn còn lại cùng lý do. Không báo đã dọn
   nếu file còn bị khóa hoặc chưa xác định được phụ thuộc.

## Xem và duyệt

```powershell
node video-ads/core/board.mjs
```

Mở http://127.0.0.1:8794/ . Bấm từng câu để tua đến cảnh tương ứng. Duyệt
storyboard là duyệt nhịp và lời, không phải duyệt nội dung để chạy quảng cáo.
Nhận xét lưu ở localStorage của trình duyệt theo ID bản dựng. Xuất nhận xét ra
JSON để chuyển máy. Tải lại trang sau mỗi đợt render. Khởi động lại server
sau khi sửa danh mục. Thư viện cho phép tải plan JSON cho từng app và tỷ lệ.
Server chỉ đọc thư mục mặc định `dist/video-board`; không mở ra mạng LAN.

## Tạo batch mới

```powershell
python video-ads/core/studio.py init com.tranquilmind.calliq.caller all dist/studio/calliq-v2
python video-ads/core/studio.py init com.tranquiltmt.amethia cliffhanger dist/studio/amethia-v2 --ratio 4:5
python video-ads/core/studio.py render dist/studio/calliq-v2 --draft
python video-ads/core/studio.py render dist/studio/amethia-v2 --draft
```

`all` tạo từng JSON trong cùng ngành. Có thể thay thư mục đầu vào render bằng
một file JSON. Mỗi thư mục chỉ chứa các plan, không đặt báo cáo ở đó. Đặt tên
thư mục job và file bằng chữ, số, `-`, `_`. ID đầu ra là tên thư mục + tên plan
+ board/cut. Dùng tên job mới cho mỗi revision; không ghi đè. `--draft` bỏ qua
video nguồn, dùng hình vector minh họa và âm báo nhịp. Không đưa bản này lên mạng ads.

## Dựng từ footage

Đối chiếu `video-ads/app-registry/apps.csv` với listing thực tế. Tên lấy từ
dashboard có thể là slug. `templates/video-ads/recipes.csv` là các nhịp mẫu,
không phải 42 bộ asset độc lập hay lời khẳng định app có đủ tính năng.
Thay lời và thời gian theo cảnh đã xem. Ví dụ một phần tử `shots`:

```json
{"source":"../media/recording.mp4","start":4.5,"seconds":2.8,"caption":"Kiểm tra số gọi đến","mute":false}
```

- `start` theo giây trong nguồn, `seconds` tối thiểu 0.5, làm tròn theo 30 fps.
  Đường dẫn media tuyệt đối hoặc tương đối với plan. Có thể dùng nhiều nguồn.
  Giữ tỷ lệ hình gốc bằng padding; nên chuẩn bị footage đúng khung. Caption
  một dòng, dùng chuỗi rỗng nếu có sẵn phụ đề. Không tự dịch hoặc tự chọn cao trào.
- `brand`, `icon` (ảnh local, nếu trống dùng chữ cái đầu), `cta`, `endSeconds`
  điều khiển end card. Nhãn chữ cửa hàng theo platform, không phải badge chính thức.
- `look`: mint, red, blue, gold, paper, noir; có thể ghi đè `palette` bằng ba
  mã màu hex nền, nhấn, chữ. `font` là đường dẫn TTF hỗ trợ ngôn ngữ cần dùng.
  `style`: cinema (chữ hiện dần), headline (thẻ trên), editorial (thẻ dưới,
  tối dần cuối cảnh), plain (thẻ tĩnh). Style áp dụng cho bản dựng từ footage.
- `music` và `voice` là file âm thanh tùy chọn bắt đầu từ giây 0. Nhạc ở mức
  0.16, không lặp; nguồn giữ tiếng trừ `mute`. Nghe lại toàn bộ để chỉnh mix.
- `references` lưu nghiên cứu theo skill creative-research. `evidence` ghi
  listing, tính năng đã xác thực và quyền sử dụng tài liệu. Renderer yêu cầu
  trường này không rỗng nhưng không thể tự xác nhận quyền hoặc claim.

```powershell
python video-ads/core/studio.py render dist/studio/calliq-v2/reveal.json
```

MP4 H.264/AAC 30 fps, JPG và timeline JSON được xuất vào `dist/video-board`.
Kiểm tra tự động: giải mã, codec, kích thước, pixel format, fps, số frame và
thời lượng tiếng. Không thay thế việc duyệt hình, tiếng và chính sách quảng cáo.

## Chỉ đạo theo cảnh

Không gắn cứng nền vào recipe. `background` của plan hoặc từng shot có thể là
màu CSS, `"blur"` (hình chuyển động mờ từ chính nguồn), hoặc `{"image":"desk.jpg"}`.
Chỉ phần nền được crop. `anchorY` từ 0 đến 1 đặt footage ở đầu, giữa hoặc cuối
khoảng trống; `captionY` từ 0.1 đến 0.9 tính theo chiều cao canvas. `bare: true`
bỏ hộp chữ. Shot có thể đổi `style`, `palette`, `font`, `entrance` (hold, fade,
slide) và `transition` (cut, dip). Các thiết lập footage chỉ thấy ở bản render thật.

## Lớp chuyển động và footage V2

Mỗi `shot.layers` là mảng vẽ theo thứ tự trên video, chữ tĩnh hoặc ảnh
PNG/JPG/WebP. Xem `templates/video-ads/direction.json`. `in` và `out` là giây
trong shot, `x`, `y` là tỷ lệ khung. `phone` có `text`, `detail`, `symbol`,
`scale` và nhãn DEMO cố định; `focus` có `radius`; `wipe`/`shutter` dùng ở cuối
cảnh. `title`, `chapter`, `sub` nhận `text`, `size`, `color`, `font`. Khi có
layers, bản thân từng lớp điều khiển chuyển động thay cho `entrance` toàn ảnh.
`push` cho ảnh tĩnh là mức zoom cuối (1..2), chỉ dùng khi an toàn để crop.
`voiceGain`, `musicGain` từ 0 tới 4, mặc định 1 và 0.16. `filmCredit` dùng cho
trailer phim CC BY 3.0 độc lập: không có logo app hay lời hứa phim nằm trong app.

```powershell
python -B video-ads/core/test_motion.py dist/motion-new
python -B video-ads/core/examples.py dist/studio/media-v2 dist/studio/reel03
python -B video-ads/core/studio.py render dist/studio/reel03
python -B video-ads/core/inspect_cut.py dist/studio/qa03 dist/video-board/reel03-film-cut.mp4
```

`media-v2` là thư mục local, không commit. `call0.png`, `call1.png`, `call5.png`
là icon và ảnh listing Calliq (danh sách link trong `sources.json`), không phải
record màn hình. `film.mov` từ https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov
và lời từ `subtitles/TOS-en.srt`. Phim (CC) Blender Foundation | mango.blender.org,
https://creativecommons.org/licenses/by/3.0/ . Chỉ dựng trích đoạn phim, không
dùng soundtrack rời. `inspect_cut.py` cần OpenCV; xuất contact sheet và đo
LUFS/true peak trên file đã encode. Xem lại hình và nghe bằng tai trước khi chạy.

## Tải video nguồn

`channel_dl.py` liệt kê hoặc tải video, audio, phụ đề của một kênh hay một link
(YouTube, TikTok và các trang yt-dlp hỗ trợ). Cần FFmpeg, Node.js và
`python -m pip install -U "yt-dlp[default]"`.

```powershell
python video-ads/core/channel_dl.py <link> --mode list
python video-ads/core/channel_dl.py <link> --mode video --top 5 --yes
```

Chạy `list` trước để xem danh sách, chưa tải gì. File nằm ở `dist/ref/<tên_kênh>/`,
đổi bằng `--out`. Chạy lại chỉ tải phần còn thiếu. Bị chặn (429/captcha) thì script
dừng, đừng chạy lại liên tục. Chỉ đưa footage vào quảng cáo khi có quyền dùng.
Tải xong thì chọn đoạn theo mục dưới.

## Chọn đúng highlight (bắt buộc khi cắt từ footage)

Máy chỉ thấy chuyển động và âm thanh, không hiểu nội dung. Đừng render bản đề
xuất tự động khi chưa xem ảnh. Cần Python với numpy, scipy, Pillow, và FFmpeg.

```powershell
python -B video-ads/core/highlights.py scan <video> <thư-mục-mới> --seconds 20 --count 5
python -B video-ads/core/highlights.py look <video> <ảnh.jpg> <từ-giây> <đến-giây> --every 0.15
python -B video-ads/core/highlights.py check <plan.json> <thư-mục>/moments.json
```

1. Chạy `scan` trên toàn bộ video. Mở `moments.jpg` (các ứng viên) và
   `overview.jpg` (cả video). Tìm trong overview cả những khoảnh khắc đáng giá
   mà máy bỏ sót: cảnh yên, câu thoại, kết quả hiện chậm.
2. Có lời thoại thì đọc transcript trước. Câu nói quyết định điểm cắt, đỉnh âm
   thanh thì không.
3. Với mỗi đoạn, ghi được ba ý: chuẩn bị, cú chính, kết quả. Không gọi tên được
   cú chính thì bỏ đoạn đó, dù điểm cao. Menu, chuyển cảnh, credit không phải highlight.
4. Dùng `look` quanh cú chính để lấy giây chính xác. Vào trước cú chính đủ để
   hiểu chuyện gì sắp xảy ra, ra sau khi thấy kết quả.
5. Chọn theo ý nghĩa và lời hứa của quảng cáo, không theo thứ tự điểm. Đổi điểm
   cắt thì sửa luôn `peak`, và `hits` nếu plan có.
6. Chạy `check`. Nó báo cú chính bị cắt cụt hoặc trượt sát mép. Cảnh báo ở đoạn
   chọn có chủ ý thì xem lại bằng `look` rồi quyết định.
7. Sau khi render, dùng `look` trên file MP4 để xác nhận từng cú chính và kết quả còn nguyên.

## Chọn cảnh và tạo A/B tự động

Chạy tại root. Dùng `faster-whisper` và model `small` đã cache (CPU int8),
NumPy, OpenCV, FFmpeg. TTS dùng giọng mặc định Windows System.Speech, không gọi
dịch vụ trả phí. Dùng thư mục job mới cho mỗi lần chạy.

```powershell
python -B video-ads/core/auto.py templates/video-ads/film-auto.json dist/studio/filmtest --render
python -B video-ads/core/auto.py templates/video-ads/caller-auto.json dist/studio/calltest --render
python -B video-ads/core/test_auto.py dist/studio/filmtest dist/studio/calltest
```

Hai brief ví dụ dùng file local đã có trên máy. `caller-auto` dùng nhạc gốc
do `examples.py` tạo trong `dist/studio/reel02`, và **bản quay trình duyệt**
trình chiếu ảnh listing, không phải màn hình Android. Có thể ghi lại bằng
`node video-ads/core/gallery.mjs dist/studio/media-v2 new.webm` rồi chỉnh source.
Nếu thời điểm tải trang thay đổi, kiểm tra lại offset/length. Trong brief mới:

- `app` là package trong registry (caller/drama). Chọn `block` theo
  `feature:"block"`, còn lại `reveal`; drama dùng `question` khi có câu hỏi
  trong đoạn đã chọn, nếu không dùng `cliffhanger`. Ví dụ phim dùng ID Amethia
  để định tuyến **chỉ** tới ngành drama. Bỏ `filmCredit` khi thực sự chạy app.
- `source`, `music`, `icon`, `srt` tính từ root. `offset` và `length` khoanh
  vùng nguồn (giây). Mặc định đọc toàn bộ vùng vào RAM nên chia phim dài theo tập.
  `target` là thời lượng nội dung mong muốn, không bao gồm CTA.
- ASR tự chạy nếu có audio; `language` tùy chọn, `model` có thể là đường dẫn
  local, `transcribe:false` để bỏ qua. Nếu có SRT, timecode tính theo phim
  gốc; giữ ASR riêng nhưng dùng SRT thay cho lời dự đoán. `film-reviewed.srt`
  chỉnh từ TOS-en.srt theo cùng giấy phép và credit phim ở trên.
- Chấm điểm theo mức bật lên của hình và tiếng so với đoạn xung quanh, câu hỏi,
  độ phủ lời thoại và thời lượng. `peak` là đỉnh tín hiệu trong cửa sổ, không
  phải xác nhận cao trào kịch bản. Mặc định giữ mạch thoại. `montage:true`
  chọn tối đa 3 cửa sổ không giao nhau theo thứ tự gốc, hoặc trạng thái ổn định
  sau chuyển màn hình (chỉ với bản quay không tiếng, dài tối đa 90 giây). Duyệt lại ý nghĩa từng câu, độ dài chữ, ngữ cảnh và CTA.
- `hooks` là các câu mở đầu khác nhau, dùng chung timeline và audio; `voiceText`
  đọc ở CTA, tăng `endSeconds` nếu câu quá dài. Tắt bằng cách bỏ `voiceText`.
  `mute:true` tắt tiếng video gốc. Không tự dịch hay bịa thêm tính năng.
- Bỏ `--render` nếu muốn xem `transcript.json`, `ranking.json`, `selection.json`
  và sửa `plans/` trước. Mốc phân tích cộng thêm offset để ra giây nguồn;
  `shots[].start` trong plan đã là giây nguồn. Sau sửa chạy `studio.py render`
  với thư mục plans. `--render` xuất thẳng vào Cutroom và lưu QA ở `job/qa`.
  `test_auto.py` kiểm tra hai cặp fixture mẫu (2 hook, các khung tại 0.8–10s,
  tiếng CTA, đối chiếu plan); không dùng cho brief ngắn hơn.

## QA

```powershell
python -B video-ads/core/test_studio.py
node video-ads/core/check-board.mjs
```

Lệnh thứ hai dùng Playwright của pet-fusion, cần server đang chạy với ít nhất
hai video. Test dùng browser context riêng, không sửa nhận xét của team.
