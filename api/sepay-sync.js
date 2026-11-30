// C:\LifeOS\api\sepay-sync.js
export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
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