const permission = 'financial:cash_register:read';
const userPermissions = ['financial:cash_register:*'];

const [module, ...rest] = permission.split(':');
const action = rest.join(':'); // 'cash_register:read'

const has1 = userPermissions.includes(permission);
const has2 = userPermissions.includes(`${module}:*`);
const has3 = userPermissions.includes('*');
const has4 = userPermissions.includes(`*:${action}`);

// Current middleware logic:
const currentModule = permission.split(':')[0]; // 'financial'
const currentAction = permission.split(':')[1]; // 'cash_register'
const curHas1 = userPermissions.includes(permission);
const curHas2 = userPermissions.includes(`${currentModule}:*`);
const curHas3 = userPermissions.includes('*');
const curHas4 = userPermissions.includes(`*:${currentAction}`);

console.log("Current logic passes?", curHas1 || curHas2 || curHas3 || curHas4);

// To fix wildcard we should just use match or `startsWith`
const isValid = userPermissions.some(up => {
    if (up === '*') return true;
    if (up === permission) return true;
    if (up.endsWith(':*')) {
        const prefix = up.slice(0, -2); // 'financial:cash_register'
        return permission.startsWith(prefix + ':') || permission === prefix;
    }
    return false;
});
console.log("New logic passes?", isValid);
