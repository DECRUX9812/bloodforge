// Bloodforge Win32 host helpers: global hotkeys, window/app enumeration, system
// stats, clock, clipboard, media keys, taskbar visibility, and settings storage.
// Compiled into the app by Blood's FFI link step; no external DLLs are shipped.

#define _CRT_SECURE_NO_WARNINGS
#include <windows.h>
#include <shellapi.h>
#include <dwmapi.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#ifndef FORGE_API
#define FORGE_API __declspec(dllexport)
#endif

// ---------------------------------------------------------------- events

enum {
    FORGE_EV_NONE = 0,
    FORGE_EV_WIN_TAP = 1,
    FORGE_EV_ALT_TAB = 2,
    FORGE_EV_ALT_TAB_BACK = 3,
    FORGE_EV_ALT_UP = 4,
    FORGE_EV_ESC = 5,
    FORGE_EV_ENTER = 6,
    FORGE_EV_PREV = 7,
    FORGE_EV_NEXT = 8,
};

#define FORGE_EV_CAP 128
static int g_events[FORGE_EV_CAP];
static int g_ev_head = 0;
static int g_ev_tail = 0;
static HHOOK g_hook = NULL;
static int g_win_down = 0;
static int g_win_used = 0;
static int g_alt_down = 0;
static int g_alt_used = 0;
static int g_switcher_active = 0;

static void forge_push_ev(int ev) {
    int next = (g_ev_head + 1) % FORGE_EV_CAP;
    if (next == g_ev_tail) return;
    g_events[g_ev_head] = ev;
    g_ev_head = next;
}

static void forge_inject_vk(WORD vk, DWORD flags) {
    INPUT in;
    memset(&in, 0, sizeof(in));
    in.type = INPUT_KEYBOARD;
    in.ki.wVk = vk;
    in.ki.wScan = (WORD)MapVirtualKeyW(vk, MAPVK_VK_TO_VSC);
    in.ki.dwFlags = flags;
    SendInput(1, &in, sizeof(in));
}

static LRESULT CALLBACK forge_kb_proc(int nCode, WPARAM wParam, LPARAM lParam) {
    if (nCode == HC_ACTION) {
        KBDLLHOOKSTRUCT *k = (KBDLLHOOKSTRUCT *)lParam;
        int injected = (k->flags & LLKHF_INJECTED) != 0;
        if (!injected) {
            int down = (wParam == WM_KEYDOWN || wParam == WM_SYSKEYDOWN);
            int up = (wParam == WM_KEYUP || wParam == WM_SYSKEYUP);
            WORD vk = (WORD)k->vkCode;
            int is_win = (vk == VK_LWIN || vk == VK_RWIN);
            int is_alt = (vk == VK_LMENU || vk == VK_RMENU || vk == VK_MENU);
            int shift_held = (GetAsyncKeyState(VK_SHIFT) & 0x8000) != 0;

            if (g_switcher_active && down) {
                if (vk == VK_ESCAPE) { forge_push_ev(FORGE_EV_ESC); return 1; }
                if (vk == VK_RETURN) { forge_push_ev(FORGE_EV_ENTER); return 1; }
                if (vk == VK_LEFT || vk == VK_UP) { forge_push_ev(FORGE_EV_PREV); return 1; }
                if (vk == VK_RIGHT || vk == VK_DOWN) { forge_push_ev(FORGE_EV_NEXT); return 1; }
                if (vk == VK_TAB) {
                    forge_push_ev(shift_held ? FORGE_EV_PREV : FORGE_EV_NEXT);
                    return 1;
                }
            }

            if (is_win) {
                if (down) {
                    if (!g_win_down) { g_win_down = 1; g_win_used = 0; }
                    return 1;
                }
                if (up && g_win_down) {
                    g_win_down = 0;
                    if (g_win_used) {
                        forge_inject_vk(VK_LWIN, KEYEVENTF_KEYUP);
                    } else {
                        forge_push_ev(FORGE_EV_WIN_TAP);
                    }
                    return 1;
                }
            }
            if (is_alt) {
                if (down) {
                    if (!g_alt_down) { g_alt_down = 1; g_alt_used = 0; }
                    return 1;
                }
                if (up) {
                    int used = g_alt_used;
                    g_alt_down = 0;
                    g_alt_used = 0;
                    if (used) forge_inject_vk(VK_LMENU, KEYEVENTF_KEYUP);
                    else forge_push_ev(FORGE_EV_ALT_UP);
                    return 1;
                }
            }
            if (g_alt_down && down && !is_alt) {
                if (vk == VK_TAB) {
                    forge_push_ev(shift_held ? FORGE_EV_ALT_TAB_BACK : FORGE_EV_ALT_TAB);
                    return 1;
                }
                if (!g_alt_used) {
                    g_alt_used = 1;
                    forge_inject_vk(VK_LMENU, 0);
                }
            }
            if (vk == VK_TAB && down && (GetAsyncKeyState(VK_MENU) & 0x8000) != 0) {
                forge_push_ev(shift_held ? FORGE_EV_ALT_TAB_BACK : FORGE_EV_ALT_TAB);
                return 1;
            }
            if (g_win_down && down && !is_win) {
                if (!g_win_used) {
                    g_win_used = 1;
                    forge_inject_vk(VK_LWIN, 0);
                }
            }
        }
    }
    return CallNextHookEx(g_hook, nCode, wParam, lParam);
}

FORGE_API int forge_hook_install(void) {
    if (g_hook) return 1;
    g_hook = SetWindowsHookExW(WH_KEYBOARD_LL, forge_kb_proc, GetModuleHandleW(NULL), 0);
    return g_hook != NULL ? 1 : 0;
}

FORGE_API void forge_hook_uninstall(void) {
    if (g_win_used) forge_inject_vk(VK_LWIN, KEYEVENTF_KEYUP);
    if (g_alt_used) forge_inject_vk(VK_LMENU, KEYEVENTF_KEYUP);
    if (g_hook) {
        UnhookWindowsHookEx(g_hook);
        g_hook = NULL;
    }
    g_win_down = 0;
    g_win_used = 0;
    g_alt_down = 0;
    g_alt_used = 0;
    g_switcher_active = 0;
    g_ev_head = 0;
    g_ev_tail = 0;
}

FORGE_API int forge_poll_event(void) {
    if (g_ev_tail == g_ev_head) return FORGE_EV_NONE;
    int ev = g_events[g_ev_tail];
    g_ev_tail = (g_ev_tail + 1) % FORGE_EV_CAP;
    return ev;
}

FORGE_API void forge_set_switcher_active(int active) {
    g_switcher_active = active ? 1 : 0;
}

// ---------------------------------------------------------------- screen

typedef UINT(WINAPI *ForgeGetDpiForSystemFn)(void);

static UINT forge_dpi_raw(void) {
    HMODULE u = GetModuleHandleW(L"user32.dll");
    if (u) {
        ForgeGetDpiForSystemFn fn = (ForgeGetDpiForSystemFn)GetProcAddress(u, "GetDpiForSystem");
        if (fn) {
            UINT d = fn();
            if (d >= 48u) return d;
        }
    }
    HDC dc = GetDC(NULL);
    int d = dc ? GetDeviceCaps(dc, LOGPIXELSX) : 96;
    if (dc) ReleaseDC(NULL, dc);
    return d >= 48 ? (UINT)d : 96u;
}

FORGE_API int forge_screen_w(void) { return (int)GetSystemMetrics(SM_CXSCREEN); }
FORGE_API int forge_screen_h(void) { return (int)GetSystemMetrics(SM_CYSCREEN); }
FORGE_API int forge_dpi(void) { return (int)forge_dpi_raw(); }

FORGE_API void forge_work_area(int *out) {
    RECT r;
    if (!SystemParametersInfoW(SPI_GETWORKAREA, 0, &r, 0)) {
        r.left = 0; r.top = 0; r.right = GetSystemMetrics(SM_CXSCREEN); r.bottom = GetSystemMetrics(SM_CYSCREEN);
    }
    out[0] = (int)r.left; out[1] = (int)r.top; out[2] = (int)r.right; out[3] = (int)r.bottom;
}

// ---------------------------------------------------------------- time

FORGE_API void forge_local_time(int *out) {
    SYSTEMTIME st;
    GetLocalTime(&st);
    out[0] = (int)st.wYear;
    out[1] = (int)st.wMonth;
    out[2] = (int)st.wDay;
    out[3] = (int)st.wHour;
    out[4] = (int)st.wMinute;
    out[5] = (int)st.wSecond;
    out[6] = (int)st.wDayOfWeek;
    out[7] = (int)st.wMilliseconds;
}

// ---------------------------------------------------------------- stats

static ULARGE_INTEGER g_prev_idle, g_prev_kernel, g_prev_user;
static int g_prev_valid = 0;

FORGE_API void forge_stats(int *out) {
    FILETIME idle, kernel, user;
    int cpu = 0;
    if (GetSystemTimes(&idle, &kernel, &user)) {
        ULARGE_INTEGER i, k, u;
        i.LowPart = idle.dwLowDateTime; i.HighPart = (LONG)idle.dwHighDateTime;
        k.LowPart = kernel.dwLowDateTime; k.HighPart = (LONG)kernel.dwHighDateTime;
        u.LowPart = user.dwLowDateTime; u.HighPart = (LONG)user.dwHighDateTime;
        if (g_prev_valid) {
            ULONGLONG di = i.QuadPart - g_prev_idle.QuadPart;
            ULONGLONG dk = k.QuadPart - g_prev_kernel.QuadPart;
            ULONGLONG du = u.QuadPart - g_prev_user.QuadPart;
            ULONGLONG total = dk + du;
            if (total > 0) {
                ULONGLONG busy = total > di ? total - di : 0;
                cpu = (int)((busy * 100ULL) / total);
                if (cpu < 0) cpu = 0;
                if (cpu > 100) cpu = 100;
            }
        }
        g_prev_idle = i; g_prev_kernel = k; g_prev_user = u; g_prev_valid = 1;
    }
    MEMORYSTATUSEX ms;
    memset(&ms, 0, sizeof(ms));
    ms.dwLength = sizeof(ms);
    GlobalMemoryStatusEx(&ms);
    SYSTEM_POWER_STATUS ps;
    memset(&ps, 0, sizeof(ps));
    int batt = -1;
    int ac = 0;
    if (GetSystemPowerStatus(&ps)) {
        if (ps.BatteryFlag != 128 && ps.BatteryFlag != 255 && ps.BatteryLifePercent <= 100) {
            batt = (int)ps.BatteryLifePercent;
        }
        ac = ps.ACLineStatus == 1 ? 1 : 0;
    }
    out[0] = cpu;
    out[1] = (int)ms.dwMemoryLoad;
    out[2] = (int)((ms.ullTotalPhys - ms.ullAvailPhys) / 1048576ULL);
    out[3] = (int)(ms.ullTotalPhys / 1048576ULL);
    out[4] = batt;
    out[5] = ac;
    out[6] = (int)(GetTickCount64() / 1000ULL);
    out[7] = 0;
}

FORGE_API int forge_accent_color(void) {
    DWORD v = 0, sz = sizeof(v);
    if (RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\DWM", L"AccentColor",
                     RRF_RT_REG_DWORD, NULL, &v, &sz) == ERROR_SUCCESS) {
        DWORD rr = v & 0xFFu, gg = (v >> 8) & 0xFFu, bb = (v >> 16) & 0xFFu;
        return (int)((rr << 16) | (gg << 8) | bb);
    }
    sz = sizeof(v);
    if (RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\DWM", L"ColorizationColor",
                     RRF_RT_REG_DWORD, NULL, &v, &sz) == ERROR_SUCCESS) {
        return (int)(v & 0xFFFFFFu);
    }
    return 0;
}

// ---------------------------------------------------------------- windows

#define FORGE_MAX_WINDOWS 64
typedef struct {
    HWND hwnd;
    char title[512];
    char proc[128];
    DWORD pid;
} ForgeWindow;

static ForgeWindow g_windows[FORGE_MAX_WINDOWS];
static int g_window_count = 0;

static void forge_utf16_to_utf8(const wchar_t *w, char *out, int cap) {
    if (cap <= 0) return;
    out[0] = 0;
    if (!w) return;
    int wlen = (int)wcslen(w);
    int n = WideCharToMultiByte(CP_UTF8, 0, w, wlen, out, cap - 1, NULL, NULL);
    if (n <= 0) {
        int lo = 0, hi = wlen;
        while (lo < hi) {
            int mid = (lo + hi + 1) / 2;
            int m = WideCharToMultiByte(CP_UTF8, 0, w, mid, out, cap - 1, NULL, NULL);
            if (m > 0) lo = mid; else hi = mid - 1;
        }
        n = WideCharToMultiByte(CP_UTF8, 0, w, lo, out, cap - 1, NULL, NULL);
        if (n < 0) n = 0;
    }
    out[n] = 0;
}

static void forge_utf8_to_utf16(const char *s, wchar_t *out, int cap) {
    if (cap <= 0) return;
    out[0] = 0;
    if (!s) return;
    MultiByteToWideChar(CP_UTF8, 0, s, -1, out, cap);
    out[cap - 1] = 0;
}

static BOOL CALLBACK forge_enum_proc(HWND hwnd, LPARAM lp) {
    (void)lp;
    if (g_window_count >= FORGE_MAX_WINDOWS) return FALSE;
    if (!IsWindowVisible(hwnd)) return TRUE;
    if (GetWindow(hwnd, GW_OWNER) != NULL) return TRUE;
    LONG_PTR ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
    if ((ex & WS_EX_TOOLWINDOW) && !(ex & WS_EX_APPWINDOW)) return TRUE;
    if (ex & WS_EX_NOACTIVATE) return TRUE;
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (pid == 0 || pid == GetCurrentProcessId()) return TRUE;
    BOOL cloaked = FALSE;
    if (SUCCEEDED(DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &cloaked, sizeof(cloaked))) && cloaked) return TRUE;
    wchar_t title[512];
    int n = GetWindowTextW(hwnd, title, 512);
    if (n <= 0) return TRUE;
    wchar_t cls[128] = {0};
    if (GetClassNameW(hwnd, cls, 128) <= 0) return TRUE;
    if (wcscmp(cls, L"Progman") == 0 || wcscmp(cls, L"WorkerW") == 0
        || wcscmp(cls, L"Shell_TrayWnd") == 0 || wcscmp(cls, L"Shell_SecondaryTrayWnd") == 0
        || wcscmp(cls, L"Windows.UI.Core.CoreWindow") == 0 || wcscmp(cls, L"ApplicationManager_DesktopShellWindow") == 0) {
        return TRUE;
    }
    char proc[128] = "";
    HANDLE hp = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (hp) {
        wchar_t path[1024];
        DWORD sz = 1024;
        if (QueryFullProcessImageNameW(hp, 0, path, &sz)) {
            const wchar_t *base = wcsrchr(path, L'\\');
            base = base ? base + 1 : path;
            forge_utf16_to_utf8(base, proc, (int)sizeof(proc));
        }
        CloseHandle(hp);
    }
    ForgeWindow *w = &g_windows[g_window_count];
    w->hwnd = hwnd;
    w->pid = pid;
    forge_utf16_to_utf8(title, w->title, (int)sizeof(w->title));
    strncpy(w->proc, proc, sizeof(w->proc) - 1);
    w->proc[sizeof(w->proc) - 1] = 0;
    g_window_count++;
    return TRUE;
}

FORGE_API int forge_windows_refresh(void) {
    g_window_count = 0;
    EnumWindows(forge_enum_proc, 0);
    return g_window_count;
}

FORGE_API int forge_window_count(void) { return g_window_count; }

FORGE_API unsigned long long forge_window_hwnd(int i) {
    if (i < 0 || i >= g_window_count) return 0ULL;
    return (unsigned long long)(uintptr_t)g_windows[i].hwnd;
}

FORGE_API int forge_window_title(int i, char *buf, size_t cap) {
    if (i < 0 || i >= g_window_count || cap == 0) return 0;
    strncpy(buf, g_windows[i].title, cap - 1);
    buf[cap - 1] = 0;
    return (int)strlen(buf);
}

FORGE_API int forge_window_proc(int i, char *buf, size_t cap) {
    if (i < 0 || i >= g_window_count || cap == 0) return 0;
    strncpy(buf, g_windows[i].proc, cap - 1);
    buf[cap - 1] = 0;
    return (int)strlen(buf);
}

FORGE_API int forge_window_pid(int i) {
    if (i < 0 || i >= g_window_count) return 0;
    return (int)g_windows[i].pid;
}

FORGE_API void forge_window_activate(unsigned long long hwnd) {
    HWND h = (HWND)(uintptr_t)hwnd;
    if (!h || !IsWindow(h)) return;
    if (IsIconic(h)) ShowWindow(h, SW_RESTORE);
    else ShowWindow(h, SW_SHOW);
    DWORD fg_tid = GetWindowThreadProcessId(GetForegroundWindow(), NULL);
    DWORD my_tid = GetCurrentThreadId();
    DWORD target_tid = GetWindowThreadProcessId(h, NULL);
    int attach_fg = (fg_tid != 0 && fg_tid != my_tid);
    int attach_target = (target_tid != 0 && target_tid != my_tid && target_tid != fg_tid);
    if (attach_fg) AttachThreadInput(my_tid, fg_tid, TRUE);
    if (attach_target) AttachThreadInput(my_tid, target_tid, TRUE);
    SetWindowPos(h, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
    BringWindowToTop(h);
    SetForegroundWindow(h);
    SetFocus(h);
    if (attach_target) AttachThreadInput(my_tid, target_tid, FALSE);
    if (attach_fg) AttachThreadInput(my_tid, fg_tid, FALSE);
}

FORGE_API void forge_window_close(unsigned long long hwnd) {
    HWND h = (HWND)(uintptr_t)hwnd;
    if (h && IsWindow(h)) PostMessageW(h, WM_CLOSE, 0, 0);
}

FORGE_API unsigned long long forge_foreground_window(void) {
    return (unsigned long long)(uintptr_t)GetForegroundWindow();
}

FORGE_API int forge_window_title_of(unsigned long long hwnd, char *buf, size_t cap) {
    HWND h = (HWND)(uintptr_t)hwnd;
    if (!h || !IsWindow(h) || cap == 0) { if (cap > 0) buf[0] = 0; return 0; }
    DWORD fg_pid = 0;
    GetWindowThreadProcessId(h, &fg_pid);
    if (fg_pid == GetCurrentProcessId()) { buf[0] = 0; return 0; }
    wchar_t title[512];
    int n = GetWindowTextW(h, title, 512);
    if (n <= 0) { buf[0] = 0; return 0; }
    forge_utf16_to_utf8(title, buf, cap);
    return (int)strlen(buf);
}

// ---------------------------------------------------------------- apps

#define FORGE_MAX_APPS 256
typedef struct {
    char name[192];
    char path[640];
    int kind;
} ForgeApp;

static ForgeApp g_apps[FORGE_MAX_APPS];
static int g_app_count = 0;

static void forge_add_app(const wchar_t *name, const wchar_t *path, int kind) {
    if (g_app_count >= FORGE_MAX_APPS) return;
    char n8[192], p8[640];
    forge_utf16_to_utf8(name, n8, (int)sizeof(n8));
    forge_utf16_to_utf8(path, p8, (int)sizeof(p8));
    if (n8[0] == 0 || p8[0] == 0) return;
    for (int i = 0; i < g_app_count; i++) {
        if (_stricmp(g_apps[i].name, n8) == 0) return;
    }
    ForgeApp *a = &g_apps[g_app_count++];
    strncpy(a->name, n8, sizeof(a->name) - 1);
    a->name[sizeof(a->name) - 1] = 0;
    strncpy(a->path, p8, sizeof(a->path) - 1);
    a->path[sizeof(a->path) - 1] = 0;
    a->kind = kind;
}

static int forge_contains_ci(const wchar_t *hay, const wchar_t *needle) {
    size_t nl = wcslen(needle);
    if (nl == 0) return 1;
    for (const wchar_t *p = hay; *p; p++) {
        size_t i = 0;
        while (i < nl && p[i] && towlower(p[i]) == towlower(needle[i])) i++;
        if (i == nl) return 1;
    }
    return 0;
}

static void forge_scan_dir(const wchar_t *dir, int depth) {
    if (depth > 6 || g_app_count >= FORGE_MAX_APPS) return;
    wchar_t pat[MAX_PATH];
    swprintf(pat, MAX_PATH, L"%ls\\*", dir);
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW(pat, &fd);
    if (h == INVALID_HANDLE_VALUE) return;
    do {
        if (wcscmp(fd.cFileName, L".") == 0 || wcscmp(fd.cFileName, L"..") == 0) continue;
        wchar_t full[MAX_PATH];
        swprintf(full, MAX_PATH, L"%ls\\%ls", dir, fd.cFileName);
        if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
            forge_scan_dir(full, depth + 1);
            continue;
        }
        const wchar_t *dot = wcsrchr(fd.cFileName, L'.');
        if (!dot) continue;
        int kind = -1;
        if (_wcsicmp(dot, L".lnk") == 0) kind = 0;
        else if (_wcsicmp(dot, L".exe") == 0) kind = 1;
        else if (_wcsicmp(dot, L".url") == 0) kind = 2;
        if (kind < 0) continue;
        wchar_t name[128];
        size_t len = (size_t)(dot - fd.cFileName);
        if (len >= 128) len = 127;
        wcsncpy(name, fd.cFileName, len);
        name[len] = 0;
        if (forge_contains_ci(name, L"uninstall")) continue;
        forge_add_app(name, full, kind);
    } while (FindNextFileW(h, &fd));
    FindClose(h);
}

FORGE_API int forge_apps_refresh(void) {
    g_app_count = 0;
    wchar_t buf[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"APPDATA", buf, MAX_PATH);
    if (n > 0 && n < MAX_PATH) {
        wchar_t dir[MAX_PATH];
        swprintf(dir, MAX_PATH, L"%ls\\Microsoft\\Windows\\Start Menu\\Programs", buf);
        forge_scan_dir(dir, 0);
    }
    n = GetEnvironmentVariableW(L"ProgramData", buf, MAX_PATH);
    if (n > 0 && n < MAX_PATH) {
        wchar_t dir[MAX_PATH];
        swprintf(dir, MAX_PATH, L"%ls\\Microsoft\\Windows\\Start Menu\\Programs", buf);
        forge_scan_dir(dir, 0);
    }
    // Built-in entries that exist on every Windows 11 install (and under Wine).
    static const struct { const wchar_t *name; const wchar_t *path; } builtins[] = {
        { L"Notepad", L"notepad.exe" },
        { L"Calculator", L"calc.exe" },
        { L"Paint", L"mspaint.exe" },
        { L"File Explorer", L"explorer.exe" },
        { L"Terminal", L"cmd.exe" },
        { L"Settings", L"ms-settings:" },
        { L"Task Manager", L"taskmgr.exe" },
        { L"Control Panel", L"control.exe" },
        { L"Registry Editor", L"regedit.exe" },
        { L"Microsoft Edge", L"msedge.exe" },
    };
    for (size_t i = 0; i < sizeof(builtins) / sizeof(builtins[0]); i++) {
        forge_add_app(builtins[i].name, builtins[i].path, 3);
    }
    return g_app_count;
}

FORGE_API int forge_app_count(void) { return g_app_count; }

FORGE_API int forge_app_name(int i, char *buf, size_t cap) {
    if (i < 0 || i >= g_app_count || cap == 0) return 0;
    strncpy(buf, g_apps[i].name, cap - 1);
    buf[cap - 1] = 0;
    return (int)strlen(buf);
}

FORGE_API int forge_app_path(int i, char *buf, size_t cap) {
    if (i < 0 || i >= g_app_count || cap == 0) return 0;
    strncpy(buf, g_apps[i].path, cap - 1);
    buf[cap - 1] = 0;
    return (int)strlen(buf);
}

FORGE_API int forge_app_kind(int i) {
    if (i < 0 || i >= g_app_count) return 0;
    return g_apps[i].kind;
}

FORGE_API int forge_launch(const char *path, size_t len) {
    char tmp[1024];
    if (len >= sizeof(tmp)) len = sizeof(tmp) - 1;
    memcpy(tmp, path, len); tmp[len] = 0;
    wchar_t wpath[1024];
    forge_utf8_to_utf16(tmp, wpath, 1024);
    if (wpath[0] == 0) return 0;
    HINSTANCE r = ShellExecuteW(NULL, L"open", wpath, NULL, NULL, SW_SHOWNORMAL);
    return ((INT_PTR)r > 32) ? 1 : 0;
}

// ---------------------------------------------------------------- fonts

static int forge_is_wine(void) {
    HMODULE n = GetModuleHandleW(L"ntdll.dll");
    return n && GetProcAddress(n, "wine_get_version") != NULL ? 1 : 0;
}

typedef struct { const wchar_t *want; int found; } ForgeFontProbe;

static int CALLBACK forge_font_enum_proc(const LOGFONTW *lf, const TEXTMETRICW *tm, DWORD type, LPARAM lp) {
    (void)tm; (void)type;
    ForgeFontProbe *p = (ForgeFontProbe *)lp;
    if (_wcsicmp(lf->lfFaceName, p->want) == 0) { p->found = 1; return 0; }
    return 1;
}

static int forge_font_available(const wchar_t *name) {
    HDC dc = GetDC(NULL);
    if (!dc) return 0;
    LOGFONTW lf;
    memset(&lf, 0, sizeof(lf));
    lf.lfCharSet = DEFAULT_CHARSET;
    wcsncpy(lf.lfFaceName, name, 31);
    ForgeFontProbe p = { name, 0 };
    EnumFontFamiliesExW(dc, &lf, forge_font_enum_proc, (LPARAM)&p, 0);
    ReleaseDC(NULL, dc);
    return p.found;
}

FORGE_API int forge_font_family(int mono, char *buf, size_t cap) {
    static const wchar_t *sans_win[] = { L"Segoe UI", L"Arial", L"Noto Sans", L"Liberation Sans", L"DejaVu Sans", L"Tahoma" };
    static const wchar_t *sans_wine[] = { L"Noto Sans", L"Liberation Sans", L"DejaVu Sans", L"Segoe UI", L"Arial", L"Tahoma" };
    static const wchar_t *monos[] = { L"Cascadia Mono", L"Consolas", L"DejaVu Sans Mono", L"Liberation Mono", L"Courier New" };
    if (cap == 0) return 0;
    buf[0] = 0;
    if (mono) {
        for (size_t i = 0; i < sizeof(monos) / sizeof(monos[0]); i++) {
            if (forge_font_available(monos[i])) { forge_utf16_to_utf8(monos[i], buf, (int)cap); return (int)strlen(buf); }
        }
    } else {
        const wchar_t **list = forge_is_wine() ? sans_wine : sans_win;
        for (size_t i = 0; i < 6u; i++) {
            if (forge_font_available(list[i])) { forge_utf16_to_utf8(list[i], buf, (int)cap); return (int)strlen(buf); }
        }
    }
    return 0;
}

// ---------------------------------------------------------------- misc

FORGE_API void forge_clipboard_set(const char *utf8, size_t len) {
    char tmp[1024];
    if (len >= sizeof(tmp)) len = sizeof(tmp) - 1;
    memcpy(tmp, utf8, len); tmp[len] = 0;
    wchar_t w[1024];
    forge_utf8_to_utf16(tmp, w, 1024);
    size_t bytes = (wcslen(w) + 1) * sizeof(wchar_t);
    if (!OpenClipboard(NULL)) return;
    EmptyClipboard();
    HGLOBAL h = GlobalAlloc(GMEM_MOVEABLE, bytes);
    if (h) {
        void *p = GlobalLock(h);
        if (p) {
            memcpy(p, w, bytes);
            GlobalUnlock(h);
            if (!SetClipboardData(CF_UNICODETEXT, h)) GlobalFree(h);
        } else {
            GlobalFree(h);
        }
    }
    CloseClipboard();
}

FORGE_API void forge_media_key(int key) {
    WORD vk = 0;
    switch (key) {
        case 0: vk = VK_MEDIA_PLAY_PAUSE; break;
        case 1: vk = VK_MEDIA_NEXT_TRACK; break;
        case 2: vk = VK_MEDIA_PREV_TRACK; break;
        case 3: vk = VK_VOLUME_UP; break;
        case 4: vk = VK_VOLUME_DOWN; break;
        case 5: vk = VK_VOLUME_MUTE; break;
        default: return;
    }
    INPUT in;
    memset(&in, 0, sizeof(in));
    in.type = INPUT_KEYBOARD;
    in.ki.wVk = vk;
    in.ki.wScan = (WORD)MapVirtualKeyW(vk, MAPVK_VK_TO_VSC);
    in.ki.dwFlags = KEYEVENTF_EXTENDEDKEY;
    SendInput(1, &in, sizeof(in));
    in.ki.dwFlags = KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP;
    SendInput(1, &in, sizeof(in));
}

static BOOL CALLBACK forge_taskbar_proc(HWND hwnd, LPARAM lp) {
    int show = (int)lp;
    wchar_t cls[64] = {0};
    if (GetClassNameW(hwnd, cls, 64) <= 0) return TRUE;
    if (wcscmp(cls, L"Shell_TrayWnd") == 0 || wcscmp(cls, L"Shell_SecondaryTrayWnd") == 0) {
        ShowWindow(hwnd, show ? SW_SHOW : SW_HIDE);
    }
    return TRUE;
}

FORGE_API void forge_taskbar_show(int show) {
    EnumWindows(forge_taskbar_proc, (LPARAM)(show ? 1 : 0));
}

FORGE_API void forge_lock_workstation(void) { LockWorkStation(); }

FORGE_API int forge_settings_load(char *buf, size_t cap) {
    if (cap == 0) return 0;
    buf[0] = 0;
    wchar_t dir[MAX_PATH], path[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"APPDATA", dir, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) return 0;
    swprintf(path, MAX_PATH, L"%ls\\Bloodforge", dir);
    CreateDirectoryW(path, NULL);
    swprintf(path, MAX_PATH, L"%ls\\Bloodforge\\settings.ini", dir);
    HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) return 0;
    DWORD got = 0;
    ReadFile(h, buf, (DWORD)cap - 1, &got, NULL);
    CloseHandle(h);
    buf[got < (DWORD)cap ? got : (DWORD)cap - 1] = 0;
    return (int)got;
}

FORGE_API int forge_settings_save(const char *text, size_t len) {
    wchar_t dir[MAX_PATH], path[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"APPDATA", dir, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) return 0;
    swprintf(path, MAX_PATH, L"%ls\\Bloodforge", dir);
    CreateDirectoryW(path, NULL);
    swprintf(path, MAX_PATH, L"%ls\\Bloodforge\\settings.ini", dir);
    HANDLE h = CreateFileW(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) return 0;
    DWORD wrote = 0;
    DWORD want = (DWORD)len;
    WriteFile(h, text, want, &wrote, NULL);
    CloseHandle(h);
    return wrote == want ? 1 : 0;
}
