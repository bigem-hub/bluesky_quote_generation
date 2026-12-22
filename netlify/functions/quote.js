const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/quote");

exports.handler = wrapVercelHandler(handler);
