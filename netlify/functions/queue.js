const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/queue");

exports.handler = wrapVercelHandler(handler);
