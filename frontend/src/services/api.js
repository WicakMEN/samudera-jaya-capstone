import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api/v1";
const AI_BASE_URL = import.meta.env.VITE_AI_BASE_URL || `${API_BASE_URL}/ai`;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000
});

export const aiClient = axios.create({
  baseURL: AI_BASE_URL,
  timeout: 55000
});

const TOKEN_KEY = "sj_admin_token";
const USER_TOKEN_KEY = "sj_user_token";
const USER_DATA_KEY = "sj_user_account_v1";
const ADMIN_ROLES = new Set(["owner", "admin", "staff"]);

function saveAuthSession({ token, user }) {
  if (!token || !user) return;
  localStorage.setItem(USER_TOKEN_KEY, token);
  localStorage.setItem(USER_DATA_KEY, JSON.stringify(user));
  if (ADMIN_ROLES.has(String(user.role || "").toLowerCase())) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function attachAuthToken(config) {
  const token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem(USER_TOKEN_KEY);
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}

function handleAuthError(error) {
  const status = error.response?.status;
  const url = String(error.config?.url || "");
  const onDashboard = typeof window !== "undefined" && window.location.pathname.startsWith("/dashboard");
  if (status === 401 && !url.includes("/auth/") && onDashboard) {
    localStorage.removeItem(TOKEN_KEY);
    if (window.location.pathname !== "/login") {
      window.location.assign("/login");
    }
  }
  return Promise.reject(error);
}

apiClient.interceptors.request.use(attachAuthToken);
apiClient.interceptors.response.use((res) => res, handleAuthError);

if (AI_BASE_URL.startsWith(API_BASE_URL)) {
  aiClient.interceptors.request.use(attachAuthToken);
  aiClient.interceptors.response.use((res) => res, handleAuthError);
}

export const getStoredAccountUser = () => {
  try {
    const raw = localStorage.getItem(USER_DATA_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const fetchAuthConfig = async () => {
  const res = await apiClient.get("/auth/config");
  return res.data.data;
};

export const registerAccount = async (payload) => {
  const res = await apiClient.post("/auth/register", payload);
  saveAuthSession(res.data.data);
  return res.data.data;
};

export const loginAccount = async (credentials) => {
  const res = await apiClient.post("/auth/login", credentials);
  saveAuthSession(res.data.data);
  return res.data.data;
};

export const loginAdmin = loginAccount;

export const loginWithGoogle = async (payload) => {
  const res = await apiClient.post("/auth/google", payload);
  saveAuthSession(res.data.data);
  return res.data.data;
};

export const forgotPasswordAccount = async (email) => {
  const res = await apiClient.post("/auth/forgot-password", { email });
  return res.data;
};

export const resetPasswordAccount = async (payload) => {
  const res = await apiClient.post("/auth/reset-password", payload);
  return res.data;
};

export const fetchMyProfile = async () => {
  const res = await apiClient.get("/auth/me");
  if (res.data?.data) {
    localStorage.setItem(USER_DATA_KEY, JSON.stringify(res.data.data));
  }
  return res.data.data;
};

export const updateMyProfile = async (payload) => {
  const res = await apiClient.patch("/auth/me", payload);
  if (res.data?.data) {
    localStorage.setItem(USER_DATA_KEY, JSON.stringify(res.data.data));
  }
  return res.data.data;
};

export const fetchMyOrders = async () => {
  const res = await apiClient.get("/my/orders");
  return res.data.data;
};

export const logoutAccount = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_TOKEN_KEY);
  localStorage.removeItem(USER_DATA_KEY);
};

export const logoutAdmin = logoutAccount;

export const isAdminAuthenticated = () => Boolean(localStorage.getItem(TOKEN_KEY));
export const isUserAuthenticated = () => Boolean(localStorage.getItem(USER_TOKEN_KEY) || localStorage.getItem(TOKEN_KEY));

export const fetchMenus = async () => {
  const res = await apiClient.get("/menus");
  return res.data.data;
};

export const fetchRecipes = async () => {
  const res = await apiClient.get("/recipes");
  return res.data.data;
};

export const createMenu = async (payload) => {
  const res = await apiClient.post("/menus", payload);
  return res.data.data;
};

export const updateMenu = async (id, payload) => {
  const res = await apiClient.patch(`/menus/${id}`, payload);
  return res.data.data;
};

export const deleteMenu = async (id) => {
  const res = await apiClient.delete(`/menus/${id}`);
  return res.data.data;
};

export const uploadMenuPhoto = async (menuId, file) => {
  const formData = new FormData();
  formData.append("photo", file);
  const res = await apiClient.post(`/menus/${menuId}/photo`, formData, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
};

export const uploadTempMenuPhoto = async (file) => {
  const formData = new FormData();
  formData.append("photo", file);
  const res = await apiClient.post("/uploads/menu-photo", formData, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
};

export const fetchPromos = async () => {
  const res = await apiClient.get("/promos");
  return res.data.data;
};

export const fetchAdminPromos = async () => {
  const res = await apiClient.get("/promos/admin");
  return res.data.data;
};

export const createPromo = async (payload) => {
  const res = await apiClient.post("/promos", payload);
  return res.data.data;
};

export const updatePromo = async (id, payload) => {
  const res = await apiClient.patch(`/promos/${id}`, payload);
  return res.data.data;
};

export const deletePromo = async (id) => {
  const res = await apiClient.delete(`/promos/${id}`);
  return res.data.data;
};

export const uploadPromoPhoto = async (promoId, file) => {
  const formData = new FormData();
  formData.append("photo", file);
  const res = await apiClient.post(`/promos/${promoId}/photo`, formData, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
};

export const uploadTempPromoPhoto = async (file) => {
  const formData = new FormData();
  formData.append("photo", file);
  const res = await apiClient.post("/uploads/promo-photo", formData, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
};

export const fetchStoreLocation = async (coords = null) => {
  const params = coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)
    ? { lat: coords.lat, lng: coords.lng }
    : {};
  const res = await apiClient.get("/store/location", { params });
  return res.data.data;
};

export const uploadPaymentProof = async (file) => {
  const formData = new FormData();
  formData.append("photo", file);
  const res = await apiClient.post("/uploads/payment-proof", formData, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
};

export const createOrder = async (payload) => {
  const res = await apiClient.post("/orders", payload);
  return res.data.data;
};

export const lookupOrderReceipt = async (order_code, pickup_pin) => {
  const res = await apiClient.post("/orders/lookup", { order_code, pickup_pin });
  return res.data.data;
};

export const cancelOrderByBuyer = async (order_code, pickup_pin, reason = "") => {
  const res = await apiClient.post("/orders/cancel-by-buyer", { order_code, pickup_pin, reason });
  return res.data.data;
};

export const fetchOrders = async (status) => {
  const res = await apiClient.get("/orders", { params: status ? { status } : {} });
  return res.data.data;
};

export const verifyOrderPayment = async (orderId, action, reason = "") => {
  const res = await apiClient.patch(`/orders/${orderId}/payment`, { action, reason });
  return res.data.data;
};

export const updateOrderStatus = async (orderId, status) => {
  const res = await apiClient.patch(`/orders/${orderId}/status`, { status });
  return res.data.data;
};

export const createOfflineTransaction = async (payload) => {
  const res = await apiClient.post("/transactions/offline", payload);
  return res.data.data;
};

export const fetchIngredients = async () => {
  const res = await apiClient.get("/ingredients");
  return res.data.data;
};

export const fetchStockLogs = async (limit = 30) => {
  const res = await apiClient.get("/ingredients/logs", { params: { limit } });
  return res.data.data;
};

export const restockIngredients = async (payload) => {
  const res = await apiClient.post("/ingredients/restock", payload);
  return res.data.data;
};

export const adjustIngredientStock = async (id, payload) => {
  const res = await apiClient.patch(`/ingredients/${id}/adjust`, payload);
  return res.data.data;
};

export const fetchAnalyticsSummary = async (arg = 7) => {
  const params =
    typeof arg === "object" && arg !== null
      ? {
          ...(arg.days ? { days: arg.days } : {}),
          ...(arg.startDate ? { start_date: arg.startDate } : {}),
          ...(arg.endDate ? { end_date: arg.endDate } : {})
        }
      : { days: arg };
  const res = await apiClient.get("/analytics/summary", { params });
  return res.data.data;
};

export const getExportCsvUrl = () => `${API_BASE_URL}/reports/sales/export?format=csv`;

function triggerBlobDownload(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export const downloadSalesReport = async (format = "csv", { startDate, endDate } = {}) => {
  const params = { format };
  if (startDate) params.start_date = startDate;
  if (endDate) params.end_date = endDate;

  const res = await apiClient.get("/reports/sales/export", {
    params,
    responseType: "blob"
  });
  const ext = format === "pdf" ? "pdf" : "csv";
  triggerBlobDownload(res.data, `laporan-penjualan-samudera-jaya.${ext}`);
};

export const downloadReport = async ({
  type = "analytics",
  format = "pdf",
  days,
  startDate,
  endDate,
  filename
} = {}) => {
  const params = { type, format };
  if (days) params.days = days;
  if (startDate) params.start_date = startDate;
  if (endDate) params.end_date = endDate;

  const res = await apiClient.get("/reports/export", {
    params,
    responseType: "blob"
  });
  const ext = format === "pdf" ? "pdf" : "csv";
  const cleanName = filename || `laporan-${String(type).replace(/_/g, "-")}-samudera-jaya.${ext}`;
  triggerBlobDownload(res.data, cleanName);
  return cleanName;
};

export const downloadCustomAiDocument = async (documentPayload, format = "pdf") => {
  const fmt = format === "csv" ? "csv" : format === "md" ? "md" : "pdf";
  const res = await apiClient.post(
    "/reports/custom-export",
    { document: documentPayload, format: fmt },
    { responseType: "blob" }
  );
  const rawSlug = String(documentPayload?.filename_slug || documentPayload?.title || "laporan-kustom")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "laporan-kustom";
  const cleanName = `ai-${rawSlug}-samudera-jaya.${fmt}`;
  triggerBlobDownload(res.data, cleanName);
  return cleanName;
};

export const parseRestockAI = async ({ text, imageFile }) => {
  if (imageFile) {
    const formData = new FormData();
    formData.append("input_type", text ? "hybrid" : "image");
    formData.append("image", imageFile);
    if (text) formData.append("text", text);
    const res = await aiClient.post("/restock-parse", formData, {
      headers: { "Content-Type": "multipart/form-data" }
    });
    return res.data.data;
  }

  const res = await aiClient.post("/restock-parse", {
    input_type: "text",
    text
  });
  return res.data.data;
};

export const transcribeAudioAI = async (audioBlob, filename = "voice.webm") => {
  const formData = new FormData();
  formData.append("audio", audioBlob, filename);
  const res = await aiClient.post("/transcribe", formData, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
};

export const sendAiChat = async ({
  sessionId = "default",
  message = "",
  imageFile = null,
  inventoryContext = null
}) => {
  if (imageFile) {
    const formData = new FormData();
    formData.append("session_id", sessionId);
    formData.append("message", message || "");
    if (inventoryContext) {
      formData.append("inventory_context", JSON.stringify(inventoryContext));
    }
    formData.append("image", imageFile);
    const res = await aiClient.post("/chat", formData, {
      headers: { "Content-Type": "multipart/form-data" }
    });
    return res.data.data;
  }

  const res = await aiClient.post("/chat", {
    session_id: sessionId,
    message: message || "",
    inventory_context: inventoryContext || {}
  });
  return res.data.data;
};

export const fetchAiChatSession = async (sessionId = "default") => {
  const res = await aiClient.get(`/chat/${encodeURIComponent(sessionId)}`);
  return res.data.data;
};

export const clearAiChatSession = async (sessionId = "default") => {
  const res = await aiClient.delete(`/chat/${encodeURIComponent(sessionId)}`);
  return res.data.data;
};

export const clearAiPendingDraft = async (sessionId = "default") => {
  const res = await aiClient.delete(`/chat/${encodeURIComponent(sessionId)}/draft`);
  return res.data.data;
};

export const fetchAiLogs = async (limit = 50) => {
  const res = await aiClient.get("/logs", { params: { limit } });
  return res.data.data?.logs || [];
};

export const clearAiLogs = async () => {
  const res = await aiClient.delete("/logs");
  return res.data.data;
};

export const fetchAiSettings = async () => {
  const res = await aiClient.get("/settings");
  return res.data.data;
};

export const updateAiSettings = async (payload) => {
  const res = await aiClient.patch("/settings", payload);
  return res.data.data;
};

export const testAiConnection = async () => {
  const res = await aiClient.post("/settings/test");
  return res.data.data;
};

export const fetchAdminEmails = async (limit = 50) => {
  const res = await apiClient.get("/admin/emails", { params: { limit } });
  return res.data.data || [];
};

export const sendAdminTestEmail = async (to_email) => {
  const res = await apiClient.post("/admin/emails/test", { to_email });
  return res.data;
};

export const fetchAdminIntegrations = async () => {
  const res = await apiClient.get("/admin/integrations");
  return res.data.data;
};

export const updateAdminIntegrations = async (payload) => {
  const res = await apiClient.patch("/admin/integrations", payload);
  return res.data.data;
};
