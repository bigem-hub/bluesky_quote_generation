const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/auth");

exports.handler = wrapVercelHandler(handler);
