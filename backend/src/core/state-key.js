// events 是消费型通知，读取后可能消失，不用于判断局面是否变化。
module.exports = ({ events, ...raw }) => JSON.stringify(raw);
