import threading
from app.db import init
from app.main import worker
if __name__=='__main__':
    init(); worker(threading.Event())
