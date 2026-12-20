const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/discover");

exports.handler = wrapVercelHandler(handler);
