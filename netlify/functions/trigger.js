const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/trigger");

exports.handler = wrapVercelHandler(handler);
