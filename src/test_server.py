"""Local API regression checks after centralizing administration."""
import http.cookiejar, importlib.util, json, tempfile, threading, urllib.request, urllib.error
from pathlib import Path
spec=importlib.util.spec_from_file_location("desk_server",Path(__file__).resolve().parents[1]/"server.py")
server=importlib.util.module_from_spec(spec); spec.loader.exec_module(server)
with tempfile.TemporaryDirectory() as tmp:
    server.DB=Path(tmp)/"test.sqlite3"; server.initialize()
    httpd=server.ThreadingHTTPServer(("127.0.0.1",0),server.Handler)
    threading.Thread(target=httpd.serve_forever,daemon=True).start()
    base="http://127.0.0.1:"+str(httpd.server_port)
    client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def call(path,data=None,expected=200):
        body=json.dumps(data).encode() if data is not None else None
        req=urllib.request.Request(base+path,data=body,headers={"Content-Type":"application/json"} if body else {})
        try: response=client.open(req)
        except urllib.error.HTTPError as e: response=e
        with response:
            assert response.status==expected,(path,response.status,expected)
            return json.loads(response.read())
    try:
        call("/admin",expected=404); call("/api/admin/stats",expected=404)
        call("/api/admin/login",{"password":"anything"},expected=404)
        call("/api/register",{"name":"Test Player"})
        match=call("/api/match/start",{"mode":"campaign"})
        assert match["points"]==15
        for _ in range(12): balance=call("/api/shot",{})["points"]
        assert balance==3
        call("/api/reward/start",{},expected=404)
        call("/api/match/end",{"id":match["id"],"result":"win","score0":2,"score1":1})
        print("Passed: registration, match, points and disabled individual admin.")
    finally: httpd.shutdown();httpd.server_close()
