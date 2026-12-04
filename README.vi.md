<div align="center">

# Spec2RTL Studio

**Studio Thiết Kế & Tổng Hợp Phần Cứng SystemVerilog / FPGA Đa Tác Nhân**  
*Quy Trình Spec2RTL+ 5 Giai Đoạn · Code Mode (PTC) · System-1 Decision Control Plane · Kiểm Chứng EDA 3 Cổng · Cockpit Sơ Đồ Trực Tiếp*

[![License: MIT](https://img.shields.io/badge/License-MIT-111111.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-111111.svg)](https://nodejs.org)
[![Tests](https://img.shields.io/badge/Tests-37%2F37%20Passing-1a4be0.svg)](#kiểm-thử--xác-minh)
[![GHCR](https://img.shields.io/badge/Docker-GHCR-1a4be0.svg)](https://github.com/quanq026/spec2rtl-studio/pkgs/container/spec2rtl-studio)
[![EDA](https://img.shields.io/badge/EDA-Verilator%20%7C%20Icarus%20%7C%20Yosys%20%7C%20Quartus-111111.svg)](docs/ARCHITECTURE.md)

[English](README.md) | **Tiếng Việt**

<br />

![Spec2RTL Studio Cockpit Sơ Đồ 5 Vùng Trực Tiếp](docs/assets/cockpit-overview.png)

</div>

---

## Tổng Quan

**Spec2RTL Studio** là một dự án mã nguồn mở độc lập chuyên thiết kế và xác minh phần cứng bằng hệ đa tác nhân (multi-agent), chuyển đổi đặc tả văn bản/PDF thành mã **SystemVerilog (IEEE 1800-2017) / Verilog-2001 / C++ HLS không suy diễn latch (0-latch), chính xác từng chu kỳ xung nhịp**, được kiểm chứng khép kín bằng bộ công cụ EDA thực tế (**Verilator**, **Icarus Verilog**, **Yosys**, và tùy chọn **Intel Quartus II Cyclone II**).

Thay vì để một vòng lặp chat đơn lẻ tự đoán lỗi cú pháp và đốt token, Spec2RTL Studio áp dụng quy trình kỹ thuật phần cứng chặt chẽ:

- **Máy Trạng Thái Spec2RTL+ 5 Giai Đoạn**: Tiếp nhận Spec → Khóa hợp đồng & đồ thị DAG không chu trình theo Wave → Mô hình Golden Python + Vector kiểm thử → Viết RTL theo thứ tự Wave → Tự phản tư (Reflection) & Ký duyệt 0-Latch.
- **Code Mode (Programmatic Tool Calling / PTC)**: Gom các vòng lặp đọc/sửa/kiểm thử nhiều lượt vào các lô thực thi JavaScript (`run_code`), giảm **47–53%** số bước LLM và giảm tới **54%** lượng output token.
- **System-1 Decision Control Plane v2**: Tự động phân bổ tầng năng lực tính toán (`economy_low` → `economy_medium` → `workhorse_high` → `frontier_xhigh`) theo vai trò tác nhân và chuỗi lỗi, chỉ leo thang đơn điệu để bảo toàn Prompt Cache, và khóa cứng bằng **Hard Abstention Gate** khi độ tin cậy dưới `0.60`.
- **Kiểm Chứng 3 Cổng EDA Độc Lập**: Mọi module bắt buộc vượt qua **Cổng 1 (Verilator Lint)**, **Cổng 2 (Mô phỏng Icarus Verilog + Auto-TB đối chiếu vector Golden)**, và **Cổng 3 (Tổng hợp Yosys 0-Latch)**, hỗ trợ thêm **Chứng minh tương đương hình thức (`yosys_equiv`)** và **Quartus II Cyclone II Timing/VWF**.
- **Cockpit Sơ Đồ 5 Vùng Trực Tiếp**: Giao diện Web SSE hiển thị thời gian thực luồng Wave DAG, trạng thái từng cổng kiểm tra, bảng kê chi phí theo tác nhân, và trình xem tệp/VCD.

---

## Kiến Trúc Hệ Thống

```mermaid
flowchart LR
  S["Spec / PDF / Prompt"] --> Z1["Vùng 1: Spec Architect<br/>summaries.md + plan.json<br/>+ info_dictionary.json"]
  Z1 --> Z2["Vùng 2: Python Golden Oracle<br/>Mô hình chuẩn +<br/>*_vectors.json"]
  Z2 --> Z3["Vùng 3: RTL Workhorse theo Wave<br/>Wave 0 Lá -> Wave 1 Top<br/>Code Mode (PTC)"]
  Z3 --> Z4["Vùng 4: Đóng Cổng EDA 3 Tầng<br/>Verilator Lint · Icarus Sim<br/>Yosys 0-Latch · Quartus VWF"]
  Z4 -->|Đạt| Z5["Vùng 5: Ký Duyệt & PPA<br/>.spec2rtl/ppa_report.json"]
  Z4 -->|Lỗi >= 2 lần| RA["Reflection Auditor<br/>Phân tích VCD + So khớp 4 trạng thái<br/>Lựa chọn 1..4"]
  RA -->|"Choice 1: Sửa Contract"| Z1
  RA -->|"Choice 2: Lỗi Module Con"| Z3
  RA -->|"Choice 3: Sửa RTL Hiện Tại"| Z3
  RA -->|"Choice 4: Dừng & Hỏi Người Dùng"| H["Cổng Phê Duyệt Người Dùng"]

  CP["System-1 Decision Control Plane<br/>4 Tầng Compute · Leo Thang Đơn Điệu<br/>Phân Tầng Economy -> Frontier"] -.-> Z1
  CP -.-> Z2
  CP -.-> Z3
  CP -.-> RA
```

Xem chi tiết kỹ thuật tại [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISION_CONTROL_PLANE.md](docs/DECISION_CONTROL_PLANE.md) và đánh giá tối ưu Harness `v1.1.0`–`v1.3.0`, Dynamic Timeout thông minh và bộ chuẩn NIST FIPS tại [docs/HARNESS_EVALUATION.md](docs/HARNESS_EVALUATION.md).

---

## Kết Quả Benchmark Thực Nghiệm

Tất cả benchmark đều chạy khép kín ở chế độ headless với **công cụ EDA thực trên WSL** và được chấm điểm bằng **bộ Verilog Oracle độc lập bên ngoài** (không bao giờ đọc testbench hay script Python do agent tự sinh). Mọi cấu hình đều đạt **100% `EXT_ORACLE_PASS`** và **0 latch**.

### 1. Ma Trận 2×2 + Control Plane v2 (`t1_nand_johnson + t2_sync_fifo`, Tầng Economy)

| Cấu Hình | Thời Gian | So Với `m00` | Số Bước LLM | Output Tokens | Tổng Tokens | Tổng Chi Phí (USD) | Chi Phí So Với `m00` | Oracle |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `m00` (`Code=OFF · Dec=OFF`) | 860.24s | mốc chuẩn | 85 | 35,963 | 1,109,805 | \$0.06508 | mốc chuẩn | 2/2 PASS |
| `m01` (`Code=OFF · Dec=ON v1`) | 1,015.97s | +18.10% | 107 | 43,363 | 1,448,075 | \$0.07973 | +22.51% | 2/2 PASS |
| `m10` (`Code=ON · Dec=OFF`) | 670.54s | -22.05% | 40 | 32,075 | 641,147 | \$0.03904 | -40.01% | 2/2 PASS |
| `m11 v1` (`Code=ON · Dec=ON v1`) | 838.76s | -2.50% | 53 | 38,729 | 913,202 | \$0.04990 | -23.33% | 2/2 PASS |
| **`m11 v2` (`Code=ON · Control Plane v2`)** | **394.21s** | **-54.17%** | **45** | **16,686** | **669,527** | **\$0.03792** | **-41.74%** | **2/2 PASS** |

> Kết hợp **Code Mode + Control Plane v2** giúp chạy **nhanh hơn 54.17%** so với mốc gốc (**nhanh hơn 41.21%** so với chỉ bật Code Mode) và giảm **41.74%** tổng chi phí.

### 2. Mạch Phức Tạp 5-Module FIPS-197 AES-128 DAG (`t3_aes128_round`, `Code=ON`)

| Cấu Hình | Thời Gian | Chênh Lệch | Số Bước | Tổng Tokens | Tổng Chi Phí (USD) | Chênh Lệch Chi Phí | Oracle |
|---|---:|---:|---:|---:|---:|---:|---|
| `Decision=OFF` | 558.19s | mốc chuẩn | 35 | 612,645 | \$0.04482 | mốc chuẩn | PASS |
| **`Control Plane v2`** | **361.04s** | **-35.32%** | 44 | 783,433 | **\$0.03848** | **-14.14%** | **PASS** |

- **Tổng hợp cả 3 mạch (`t1 + t2 + t3`, `Code=ON`)**: `755.25s` so với `1,228.73s` (**nhanh hơn 38.53%**) và `$0.07640` so với `$0.08386` (**rẻ hơn 8.90%**), giữ nguyên **100% pass Oracle độc lập**.

### 3. Phân Tầng Đa Model Economy → Frontier (`t2_sync_fifo`)

| Chiến Lược | Phân Bổ Model | Thời Gian | Số Bước | Tổng Chi Phí (USD) | Tiết Kiệm So Với Full Frontier | Oracle |
|---|---|---:|---:|---:|---:|---|
| Full Frontier (`m00`) | 100% Frontier (`gpt-5.6-terra`) | — | — | \$0.66654 | mốc chuẩn | PASS |
| **Control Plane v2 Cascade** | **70% Economy (`gpt-6-luna low/med`) + 30% Frontier (`gpt-5.6-terra`)** | **256.99s** | **20** | **\$0.20188** | **-69.71%** | **PASS** |

### 4. Ma Trận 2×2 Sạch Trên Bài Toán Mới — AXI-Stream Skid Buffer + CRC-16 (`t4_axis_pkt_crc16`, Harness `v1.1.0`)

| Cấu Hình | Thời Gian | Chênh Lệch | Số Bước | KV-Cache Hit | Output Tokens | Tổng Chi Phí (USD) | Chênh Lệch Chi Phí | Oracle |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `m00` (`Code=OFF · Dec=OFF`) | 596.49s | mốc chuẩn | 40 | 65.67% | 28,873 | \$0.03784 | mốc chuẩn | PASS (0 latch) |
| `m01` (`Code=OFF · Dec=ON v2`) | **349.94s** | **-41.33%** | 52 | 66.39% | **12,870** | \$0.03448 | -8.89% | PASS (0 latch) |
| `m10` (`Code=ON · Dec=OFF`) | 551.03s | -7.62% | **16** | 54.00% | 28,891 | **\$0.02769** | **-26.83%** | PASS (0 latch) |
| **`m11` (`Code=ON · Dec=ON v2 · v1.1.0`)** | **395.96s** | **-33.62%** | **30** | **71.00%** | **18,134** | **\$0.02809** | **-25.77%** | **PASS (0 latch)** |
| **`m11` (`Code=ON · Dec=ON v2 · v1.2.0`)** | **394.46s** | **-33.87%** | **29** | **73.98%** | **19,414** | **\$0.02656** | **-29.81%** | **PASS (0 latch)** |
| **`m11` (`Code=ON · Dec=ON v2 · v1.3.0`)** | **307.17s** | **-48.50%** | **46** | **75.01%** | **15,677** | **\$0.03119** | **-17.57%** | **PASS (0 latch)** |

### 5. Bộ 3 Chuẩn Mật Mã Chính Thức NIST FIPS (`v1.1.0` → `v1.3.0`, Chỉ Dùng `cx/gpt-6-luna`)

Tổng hợp RTL trực tiếp từ đặc tả chính thức NIST PDF/text (**FIPS 197 AES-128**, **FIPS 198-1 + 180-4 HMAC-SHA-256**, **FIPS 186-5 DSS-ECDSA**) với **10 bản vá chuẩn xác `v1.2.0` + 4 tối ưu tốc độ bất biến `v1.3.0` + Dynamic Timeout thông minh 7 kịch bản** (0 overfit):

| Chuẩn NIST | `v1.1.0 m00` (Mốc Gốc) | `v1.1.0 m11` (Trước Fix) | `v1.2.0 m11` (10 Fix) | `v1.3.0 m11` (Tăng Tốc Bất Biến + Dynamic Timeout) |
|---|---|---|---|---|
| **AES-128** (FIPS 197) | PASS · 829.76s · 53 bước · \$0.05179 | FAIL · 948.62s · 86 bước · \$0.08925 | PASS · 796.15s · 48 bước · \$0.05197 | **PASS (`completed`) · 755.48s · 54 bước · \$0.05365** (`0` latch, `5,283` cells) |
| **HMAC-SHA-256** (FIPS 198-1) | PASS · 957.68s · 68 bước · \$0.06546 | FAIL · 1,649.63s · 179 bước · \$0.16789 | PASS · 1,147.18s · 40 bước · \$0.05274 | **PASS (`completed`) · 867.38s (`-24.4%`) · 45 bước · \$0.04642** (`0` latch, `1,911` cells) |
| **DSS-ECDSA** (FIPS 186-5) | FAIL (timeout) · 1,800.05s · 147 bước · \$0.14101 | FAIL · 941.48s · 85 bước · \$0.08741 | PASS (`reflection` 1800s) · 53 bước · \$0.08837 | **PASS (`completed`) · 1,387.34s (`-22.9%`) · 57 bước · \$0.08498** (`0` latch, `971` cells, `84.33%` cache) |
| **Tổng 3 Chuẩn** | **2/3 (66.7%)** · 3,587.49s · \$0.25826 | **0/3 (0.0%)** · 3,539.73s · \$0.34455 | **3/3 (2/3 completed)** · 3,743.38s · \$0.19308 | **3/3 (`100%` completed) · 3,010.20s (`-19.6%` vs v1.2, `-16.1%` vs m00) · \$0.18505 (`-28.3%` vs m00)** |

Xem báo cáo, phân tích SOTA Harness và câu lệnh tái lập đầy đủ tại [docs/BENCHMARKS.md](docs/BENCHMARKS.md) và [docs/HARNESS_EVALUATION.md](docs/HARNESS_EVALUATION.md).

---

## Khởi Chạy Nhanh

### Yêu Cầu Hệ Thống

- **Node.js 22+** (khuyên dùng Node.js 24)
- **Bộ công cụ EDA mã nguồn mở**: `verilator`, `iverilog` (`vvp`), `yosys`, `python3` (trực tiếp trên Linux/macOS hoặc qua WSL trên Windows)
- **Cấu hình LLM**: Profile Cordis / DSH (`~/.dsh/`) và tùy chọn `OPENROUTER_API_KEY` cho chế độ System-1 hybrid.

### 1. Cài Đặt & Liên Kết Runtime

```bash
git clone https://github.com/quanq026/spec2rtl-studio.git
cd spec2rtl-studio

# Tự động liên kết runtime Cordis/DSH có sẵn trong <1 giây,
# hoặc tự động tải, vá patch và build .runtime/dsh trên máy mới:
npm run setup
```

*(Trên Windows, cài nhanh bộ công cụ EDA vào WSL bằng: `powershell -ExecutionPolicy Bypass -File .\scripts\setup-eda-wsl.ps1`.)*

### Docker & GitHub Container Registry (`ghcr.io`)

Image Open-EDA dựng sẵn (`Node 24` + `Verilator` + `Icarus Verilog` + `Yosys` + `pytest`, chạy đầy đủ 100% không cần Quartus) được GitHub Actions tự động build, chạy full test trong container và đẩy lên `ghcr.io/quanq026/spec2rtl-studio`:

```bash
cp .env.example .env
docker compose pull && docker compose up -d
docker compose logs -f spec2rtl-studio   # lấy link http://127.0.0.1:3080/?token=... để mở trình duyệt
```

- Chạy toàn bộ bộ test ngay trong container: `docker run --rm ghcr.io/quanq026/spec2rtl-studio:latest test`
- Chạy headless trên thư mục local: `docker run --rm -v "$(pwd)/work:/workspaces" -e DEEPSEEK_API_KEY ghcr.io/quanq026/spec2rtl-studio:latest headless "Design an 8-bit synchronous FIFO"`
- Mức RAM dự kiến: `~200–300 MB` lúc nghỉ, `~0.5–1.5 GB` lúc tổng hợp 3-Gate (`mem_limit: 2g` mặc định trong `docker-compose.yml`). Riêng luồng Quartus II 13.0sp1 Cyclone II `.vwf` tùy chọn chạy trực tiếp trên máy host có cài Quartus.

### 2. Mở Giao Diện Web Cockpit

```bash
# CLI đa nền tảng
node bin/spec2rtl-studio.mjs web --port 3080 --workspace ./my-hardware-project --code-mode on --decision-model on
```

Hoặc trên Windows PowerShell:

```powershell
.\scripts\run-rtl-studio.ps1 -Mode web -Port 3080 -Workspace C:\duong\dan\du-an -CodeMode on -DecisionModel on
```

Truy cập `http://127.0.0.1:3080` để làm việc với giao diện Chat + Cockpit Sơ Đồ 5 Vùng trực tiếp.

### 3. Kiểm Thử & Xác Minh

```bash
# Chạy toàn bộ bộ test tự động (37 test cases)
npm test

# Kiểm tra cấu hình runtime & danh sách model đã mở rộng
npm run dump

# Liệt kê và chạy benchmark headless song song
npm run benchmark:list
node scripts/run-benchmark.mjs --cases t1_nand_johnson,t2_sync_fifo --code-mode on --decision-model on --jobs 2
```

---

## Giấy Phép & Ghi Nhận

Phát hành theo [Giấy phép MIT](LICENSE) (`Copyright (c) 2026 quanq026`).

Spec2RTL Studio là dự án độc lập được xây dựng trên nền tảng nhân plugin mã nguồn mở **Cordis / DSH** (MIT) và các công cụ EDA mã nguồn mở. Xem chi tiết tại [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
