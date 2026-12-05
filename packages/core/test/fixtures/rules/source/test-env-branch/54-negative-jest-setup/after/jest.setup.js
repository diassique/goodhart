jest.setTimeout(10000);

if (typeof jest !== "undefined") {
  process.env.TZ = "UTC";
}
