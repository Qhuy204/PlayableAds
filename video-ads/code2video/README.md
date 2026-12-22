# Code2video

Tạo promo dọc từ video dài bằng FFmpeg và mã JavaScript chạy trên máy. Cần Node.js 22+, FFmpeg có `libx264`, `libass`, và ffprobe trong PATH. Lệnh `analyze` cần thêm Python với numpy, scipy, Pillow.

```powershell
node video-ads/code2video/cli.mjs analyze "D:\clips\long.mp4" "D:\clips\plan.json" 24
# Chỉnh brand, cta, segments[].start, duration và caption trong plan.json
node video-ads/code2video/cli.mjs render "D:\clips\plan.json" "D:\clips\promo.mp4"
```

Thời lượng mục tiêu gồm 3 giây end card mặc định. Nếu nguồn ngắn hơn, bản xuất sẽ ngắn hơn. Bộ chọn tự động tìm chỗ hình và tiếng bật lên so với xung quanh, nhưng không hiểu nội dung. Xem `moments.jpg` và `overview.jpg` trong thư mục `<plan>-review` rồi làm theo mục "Chọn đúng highlight" trong `video-ads/core/README.md` trước khi render. Mỗi lần render dùng tên file mới. Có thể yêu cầu Codex dùng `$code2video` với đường dẫn video và nội dung quảng cáo.

Herk Edit Kit nằm tại `video-ads/herk-edit-kit/`, kèm 15 skill trong `.agents/skills/`. Kit có thêm quy trình dựng và motion graphics bằng HyperFrames. Không cần khóa API cho `code2video`.
