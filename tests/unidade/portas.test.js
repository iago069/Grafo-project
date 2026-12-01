// Nome de porta grudado no nome do equipamento (assets/js/comum/esquema.js):
// "POP-X_DISTR-2_MGMT" é o equipamento POP-X_DISTR-2 na porta MGMT.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const assets = path.join(__dirname, "..", "..", "assets");
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
const zod = fs.readdirSync(path.join(assets, "vendor")).find(f => /^zod-.*\.min\.js$/.test(f));
vm.runInContext(fs.readFileSync(path.join(assets, "vendor", zod), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(assets, "js", "comum", "esquema.js"), "utf8"), ctx);
const E = ctx.GrafoEsquema;
const sep = n => { const r = E.separarPortaDoNome(n); return [r.nome, r.porta]; };

test("separa a porta do fim do nome: gerência, MikroTik, Datacom, Huawei, ZTE, Cisco, Juniper e PON", () => {
  const casos = {
    "POP-SCR03_DISTR-2_MGMT": ["POP-SCR03_DISTR-2", "MGMT"],
    "SW-CORE mgmt 1/1": ["SW-CORE", "mgmt 1/1"],
    "OLT-34_MEth0/0/1": ["OLT-34", "MEth0/0/1"],
    "SRV-01_iLO": ["SRV-01", "iLO"],
    "MX204-BORDA_fxp0": ["MX204-BORDA", "fxp0"],
    "RB-BORDA_ether1": ["RB-BORDA", "ether1"],
    "RB-BORDA_sfp-sfpplus1": ["RB-BORDA", "sfp-sfpplus1"],
    "CCR2216_qsfp28-1-1": ["CCR2216", "qsfp28-1-1"],
    "POP-X_DISTR-51_XE2": ["POP-X_DISTR-51", "XE2"],
    "POP-X_DISTR-51_HE1/1/2": ["POP-X_DISTR-51", "HE1/1/2"],
    "POP-X_DISTR-51_ten-gigabit-ethernet-1/1/3": ["POP-X_DISTR-51", "ten-gigabit-ethernet-1/1/3"],
    "SW-HUAWEI_XGE0/0/1": ["SW-HUAWEI", "XGE0/0/1"],
    "SW-HUAWEI_100GE1/0/1": ["SW-HUAWEI", "100GE1/0/1"],
    "SW-HUAWEI_Eth-Trunk1": ["SW-HUAWEI", "Eth-Trunk1"],
    "OLT-ZTE_gpon-olt_1/1/1": ["OLT-ZTE", "gpon-olt_1/1/1"],
    "OLT-ZTE_xgei-1/3/1": ["OLT-ZTE", "xgei-1/3/1"],
    "OLT-HUAWEI_GPON 0/1/0": ["OLT-HUAWEI", "GPON 0/1/0"],
    "CORE-CISCO_Te1/1/1": ["CORE-CISCO", "Te1/1/1"],
    "CORE_TPR_06_XE_0_0_34": ["CORE_TPR_06", "XE0/0/34"],
    "LINK P / OLT11- GE5": ["LINK P / OLT11", "GE5"]
  };
  for (const [nome, esperado] of Object.entries(casos)) assert.deepEqual(sep(nome), esperado, nome);
});

test("não corta nome que não termina em porta (nomes reais dos diagramas)", () => {
  for (const nome of ["POP-VAI01_DISTR-7", "SW-2", "DISTR-7", "OLT-ZTE-C600", "SW_CE6881", "OLT_ME60", "HUAWEI_MA5800", "CAM1 INTERNA",
    "NOBREAK 2KVA", "RB 5009", "DM4170-DISTRIBUICAO_CXR_219", "CORE-EVPN-L2-100G-L2", "ROTA 1", "router-pfu-02",
    "10giga-ethernet0/0", "MGMT", "ether1", "RB-GERENCIA-01", "SW-BORDA_GERENCIA", "RB_MGMT-01"]) {
    assert.deepEqual(sep(nome), [nome, ""], nome);
  }
  assert.equal(E.ehNomeDePorta("MGMT"), true);
  assert.equal(E.ehNomeDePorta("POP-X"), false);
});
