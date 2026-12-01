import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
} from "axios";

export const api = axios.create({
  baseURL: "",
  timeout: 30000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

type ToastFn = (message: string, type?: "success" | "error" | "warning") => void;

let toastFn: ToastFn | null = null;

export function setApiToast(fn: ToastFn): void {
  toastFn = fn;
}

function clearStoredAuth(): void {
  localStorage.removeItem("datazen-auth");
  localStorage.removeItem("datax-auth");
}

let refreshPromise: Promise<void> | null = null;

type ApiError = AxiosError<{ error?: { message?: string; code?: string } }>;

function notify(message: string): void {
  if (toastFn) toastFn(message, "error");
}

api.interceptors.response.use(
  (res) => res,
  async (error: ApiError) => {
    const originalRequest = error.config as RetryableConfig | undefined;
    if (!originalRequest) return Promise.reject(error);

    if (error.response?.status === 503 && error.response?.data?.error?.code === "MAINTENANCE_MODE") {
      clearStoredAuth();
      window.location.href = "/login?maintenance=1";
      return Promise.reject(error);
    }

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/api/auth/refresh") &&
      !originalRequest.url?.includes("/api/auth/login")
    ) {
      originalRequest._retry = true;

      try {
        if (!refreshPromise) {
          refreshPromise = (async () => {
            await axios.post("/api/auth/refresh", {}, { withCredentials: true });
          })();
        }
        await refreshPromise;
        refreshPromise = null;
        return api(originalRequest);
      } catch {
        refreshPromise = null;
        clearStoredAuth();
        window.location.href = "/login";
        notify("Your session expired. Please sign in again.");
        return Promise.reject(error);
      }
    }
    return Promise.reject(error);
  }
);
