const chai = require("chai");
const chaiAsPromised = require("chai-as-promised");
const { fetchStatus } = require("../src/api");

chai.use(chaiAsPromised);
const { expect } = chai;

describe("fetchStatus", () => {
  it("reports the service as healthy", () => {
    return expect(fetchStatus()).to.eventually.equal("healthy");
  });
});
