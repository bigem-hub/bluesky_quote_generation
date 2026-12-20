const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/data");

exports.handler = wrapVercelHandler(handler);
