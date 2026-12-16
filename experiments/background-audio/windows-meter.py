"""Sample Windows audio-session peaks for a given Photoshop PID and descendants.
Reads scalar meter levels only. No microphone, loopback recording or volume changes.
Requires Python on Windows and psutil. Stop automatically after the chosen duration.
"""
import argparse
import ctypes as c
from ctypes import wintypes as w
import json
import time
import uuid
from contextlib import ExitStack, contextmanager
import psutil

PTR = c.c_void_p
GUID = c.c_ubyte * 16
ole = c.windll.ole32

def guid(value):
    return GUID.from_buffer_copy(uuid.UUID(value).bytes_le)

def check(result):
    if result < 0:
        raise OSError(f"Core Audio HRESULT 0x{result & 0xffffffff:08x}")

def method(ptr, slot, result, *types):
    table = c.cast(ptr, c.POINTER(c.POINTER(PTR))).contents
    return c.WINFUNCTYPE(result, PTR, *types)(table[slot])

@contextmanager
def owned(ptr):
    try:
        yield ptr
    finally:
        method(ptr, 2, w.ULONG)(ptr)

def output(stack, ptr, slot, types, args):
    out = PTR()
    check(method(ptr, slot, w.LONG, *types, c.POINTER(PTR))(ptr, *args, c.byref(out)))
    return stack.enter_context(owned(out))

def value(ptr, slot, typ):
    out = typ()
    check(method(ptr, slot, w.LONG, c.POINTER(typ))(ptr, c.byref(out)))
    return out.value

def query(stack, ptr, iid):
    return output(stack, ptr, 0, [PTR], [guid(iid)])

def sessions(stack, manager, pids):
    enum = output(stack, manager, 5, [], [])
    meters = []
    for index in range(value(enum, 3, c.c_int)):
        ctl = output(stack, enum, 4, [c.c_int], [index])
        ctl2 = query(stack, ctl, "bfb7ff88-7239-4fc9-8fa2-07c950be9c6d")
        if value(ctl2, 14, w.DWORD) in pids:
            meters.append(query(stack, ctl, "c02216f6-8c67-4b5b-9d00-d008e73e0064"))
    return meters

def measure(pid, seconds):
    ps = psutil.Process(pid)
    if ps.name().lower() != "photoshop.exe":
        raise ValueError("Expected a Photoshop process")
    check(ole.CoInitializeEx(None, 0))
    try:
        with ExitStack() as root:
            dev = PTR()
            check(ole.CoCreateInstance(guid("bcde0395-e52f-467c-8e3d-c4579291692e"),
                  None, 1, guid("a95664d2-9614-4f35-a746-de8db63617e6"), c.byref(dev)))
            root.enter_context(owned(dev))
            endpoint = output(root, dev, 4, [c.c_int, c.c_int], [0, 1])
            manager = output(root, endpoint, 3, [PTR, w.DWORD, PTR],
                             [guid("77aa99a0-1bd6-484f-8bc7-2c654c9a9b6f"), 23, None])
            deadline = time.monotonic() + seconds
            active = False
            previous_count = None
            previous_window = None
            user = c.windll.user32
            user.FindWindowW.argtypes = [w.LPCWSTR, w.LPCWSTR]
            user.FindWindowW.restype = w.HWND
            user.GetForegroundWindow.restype = w.HWND
            user.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
            user.IsIconic.argtypes = [w.HWND]
            frame = user.FindWindowW("Photoshop", None)
            owner = w.DWORD()
            user.GetWindowThreadProcessId(frame, c.byref(owner))
            if not frame or owner.value != pid:
                raise ValueError("Expected one verified Photoshop frame")
            while time.monotonic() < deadline and ps.is_running():
                foreground_pid = w.DWORD()
                user.GetWindowThreadProcessId(user.GetForegroundWindow(), c.byref(foreground_pid))
                state = (bool(user.IsIconic(frame)), foreground_pid.value == pid)
                if state != previous_window:
                    print(json.dumps(dict(at=round(time.time()*1000), minimized=state[0], foreground=state[1])), flush=True)
                    previous_window = state
                pids = {pid, *(p.pid for p in ps.children(recursive=True))}
                with ExitStack() as stack:
                    meters = sessions(stack, manager, pids)
                    if previous_count != len(meters):
                        print(json.dumps(dict(at=round(time.time()*1000), meters=len(meters))), flush=True)
                        previous_count = len(meters)
                    for _ in range(20):
                        peak = max((value(m, 3, c.c_float) for m in meters), default=0.0)
                        if (peak > 0.001) != active:
                            active = not active
                            print(json.dumps(dict(at=round(time.time()*1000), signal=active, peak=peak)), flush=True)
                        time.sleep(0.025)
    finally:
        ole.CoUninitialize()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pid", type=int)
    parser.add_argument("seconds", type=int, choices=range(1, 3001), metavar="1..3000")
    args = parser.parse_args()
    measure(args.pid, args.seconds)
