const { wrapVercelHandler } = require("./_adapter");
const handler = require("../../api/preview");

exports.handler = wrapVercelHandler(handler);
