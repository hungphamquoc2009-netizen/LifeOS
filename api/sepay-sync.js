import { timingSafeEqual } from "node:crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const syncKey = process.env.SEPAY_SYNC_KEY;
  if (!syncKey) {
    return res.status(500).json({ error: "Chưa cấu hình SEPAY_SYNC_KEY trên Vercel." });
  }

  const suppliedKey = req.headers["x-lifeos-sync-key"];
  if (
    typeof suppliedKey !== "string" ||
    Buffer.byteLength(suppliedKey) !== Buffer.byteLength(syncKey) ||
    !timingSafeEqual(Buffer.from(suppliedKey), Buffer.from(syncKey))
  ) {
    return res.status(401).json({ error: "Khóa đồng bộ SePay không đúng hoặc chưa nhập." });
  }

  const token = process.env.SEPAY_API_TOKEN;
  const accountNumber = process.env.SEPAY_ACCOUNT_NUMBER;

  if (!token) {
    return res.status(500).json({ error: "Chưa cấu hình SEPAY_API_TOKEN trên Vercel." });
  }

  try {
    const url = new URL("https://my.sepay.vn/userapi/transactions/list");
    url.searchParams.set("limit", "25");
    if (accountNumber) {
      url.searchParams.set("account_number", accountNumber);
    }

    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        return res.status(502).json({ error: "SePay từ chối SEPAY_API_TOKEN trên Vercel." });
      }
      return res.status(response.status).json({
        error: data?.message || `SePay API trả về lỗi HTTP ${response.status}`,
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    return res.status(502).json({
      error: err?.message || "Không thể kết nối tới máy chủ SePay.",
    });
  }
}
