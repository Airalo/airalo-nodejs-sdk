const http = require("node:http");
const https = require("node:https");
const { once } = require("node:events");
const HttpClient = require("../../../src/core/HttpClient");

test("a stalled refund times out and closes without resubmission", async () => {
  const received = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => received.push([req.method, req.url]));
    // End a broken client's wait with a socket reset instead of hanging Jest.
    res.setTimeout(1500, () => res.destroy());
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  // Keep the real ClientRequest and socket, avoiding a TLS certificate fixture.
  const dispatch = jest
    .spyOn(https, "request")
    .mockImplementation(http.request);
  try {
    const client = new HttpClient({ getHttpHeaders: () => [] }).setTimeout(0.2);
    const url = `https://127.0.0.1:${server.address().port}/v2/refund`;
    await expect(client.post(url, { iccids: ["001"] })).rejects.toMatchObject({
      code: "ETIMEDOUT",
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.results[0].value.destroyed).toBe(true);
    expect(received).toEqual([["POST", "/v2/refund"]]);
  } finally {
    dispatch.mockRestore();
    server.close();
    await once(server, "close");
  }
});
