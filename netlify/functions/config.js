const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/config");

exports.handler = wrapVercelHandler(handler);
