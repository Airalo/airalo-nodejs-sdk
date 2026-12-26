const { Airalo, AiraloStatic } = require("../../../");
const SimService = require("../../../src/services/SimService");
const AiraloException = require("../../../src/exceptions/AiraloException");

jest.mock("../../../src/services/OAuthService", () =>
  jest.fn().mockImplementation(() => ({
    getAccessToken: jest.fn().mockResolvedValue("test-token"),
  })),
);

const params = {
  iccids: ["00123456789012345678"],
  reason: "INSTALLATION_FAILURE",
};
const accepted = {
  data: { refund_id: "12345", created_at: "2024-10-12 09:30" },
  meta: { message: "success" },
};
const credentials = { client_id: "test-id", client_secret: "test-secret" };

describe("requestRefund", () => {
  const http = { setHeaders: jest.fn().mockReturnThis(), request: jest.fn() };
  const service = new SimService(
    { getUrl: () => "https://example.invalid/v2/" },
    http,
    "test-token",
  );

  beforeEach(() => jest.clearAllMocks());

  test("posts multipart data with the documented field encodings", async () => {
    http.request.mockResolvedValue(accepted);
    const input = {
      ...params,
      reason: "OTHERS",
      notes: "An issue",
      email: "support@example.com",
    };
    await expect(service.requestRefund(input)).resolves.toEqual(accepted);
    const [headers] = http.setHeaders.mock.calls[0];
    expect(headers).toContain("Authorization: Bearer test-token");
    const contentType = headers
      .find((h) => h.startsWith("Content-Type: "))
      .slice("Content-Type: ".length);
    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    const [url, options] = http.request.mock.calls[0];
    expect(url).toBe("https://example.invalid/v2/refund");
    expect(options.method).toBe("POST");
    const form = await new Response(options.body, {
      headers: { "Content-Type": contentType },
    }).formData();
    expect(Object.fromEntries(form)).toEqual({
      iccids: JSON.stringify(input.iccids),
      reason: '"OTHERS"',
      notes: input.notes,
      email: input.email,
    });
  });

  test.each([
    { iccids: [] },
    { iccids: Array(6).fill("001") },
    { iccids: [123] },
    { iccids: [" "] },
    { reason: "" },
    { reason: "OTHERS", notes: " " },
    { notes: "a".repeat(256) },
  ])("rejects invalid input %j before dispatch", async (invalid) => {
    await expect(
      service.requestRefund({ ...params, ...invalid }),
    ).rejects.toThrow(AiraloException);
    expect(http.request).not.toHaveBeenCalled();
  });

  test("returns the submission through the instance API", async () => {
    const sdk = await new Airalo(credentials).initialize();
    const request = jest
      .spyOn(sdk.httpClient, "request")
      .mockResolvedValue(accepted);
    await expect(sdk.requestRefund(params)).resolves.toEqual(accepted);
    expect(request).toHaveBeenCalledTimes(1);
  });

  test("propagates a rejection through the static API without resubmitting", async () => {
    await AiraloStatic.init(credentials);
    const error = new AiraloException("Too many requests");
    const request = jest
      .spyOn(AiraloStatic.httpClient, "request")
      .mockRejectedValue(error);
    await expect(AiraloStatic.requestRefund(params)).rejects.toBe(error);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
