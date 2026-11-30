import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeliusCredits } from "@/server/credit-budget";
import { heliusRpc } from "@/server/helius";

process.env.HELIUS_API_KEY = "test-key";
process.env.HELIUS_DAILY_CREDIT_BUDGET = "1000";

const OVERLOADED = { error: { code: -32603, message: "account index service overloaded, please try again." } };

const rpcReply = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("heliusRpc", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetHeliusCredits();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the result of a successful call", async () => {
    fetchMock.mockResolvedValueOnce(rpcReply({ result: { value: [1, 2] } }));
    await expect(heliusRpc("getTokenLargestAccounts", ["mint"], 0)).resolves.toEqual({ value: [1, 2] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tries once more when Helius says it is overloaded, and returns the second answer", async () => {
    fetchMock
      .mockResolvedValueOnce(rpcReply(OVERLOADED))
      .mockResolvedValueOnce(rpcReply({ result: { value: ["holder"] } }));

    await expect(heliusRpc("getTokenLargestAccounts", ["mint"], 0)).resolves.toEqual({ value: ["holder"] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up with a provider error when it is still overloaded on the second try", async () => {
    fetchMock.mockResolvedValue(rpcReply(OVERLOADED));

    await expect(heliusRpc("getTokenLargestAccounts", ["mint"], 0)).rejects.toMatchObject({
      name: "UpstreamError",
      source: "Helius",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry an error that trying again can't fix", async () => {
    fetchMock.mockResolvedValue(rpcReply({ error: { code: -32602, message: "Invalid param: not a mint" } }));

    await expect(heliusRpc("getTokenLargestAccounts", ["nope"], 0)).rejects.toMatchObject({
      name: "UpstreamError",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a reply with neither a result nor an error as a failure", async () => {
    fetchMock.mockResolvedValueOnce(rpcReply({}));
    await expect(heliusRpc("getBalance", ["wallet"], 0)).rejects.toMatchObject({ name: "UpstreamError" });
  });
});
