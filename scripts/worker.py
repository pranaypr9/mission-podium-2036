import signal
import threading
from app.db import init
from app.main import worker

if __name__ == '__main__':
    init()
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    worker(stop)
