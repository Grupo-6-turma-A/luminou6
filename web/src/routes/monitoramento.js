var express = require("express");
var router = express.Router();

var dashboardController = require("../controllers/dashboardController");

router.get("/empresas/:idEmpresa/estufas", dashboardController.listarEstufas);
router.get("/empresas/:idEmpresa/estufas/:idEstufa", dashboardController.detalharEstufa);
router.put("/empresas/:idEmpresa/estufas/:idEstufa/parametros", dashboardController.salvarParametros);
router.post("/empresas/:idEmpresa/estufas", dashboardController.criarEstufa);
router.post("/empresas/:idEmpresa/estufas/:idEstufa/sensores", dashboardController.adicionarSensor);
router.delete("/empresas/:idEmpresa/estufas/:idEstufa", dashboardController.removerEstufa);
router.put("/empresas/:idEmpresa/sensores/:idSensor/status", dashboardController.alterarStatusSensor);
router.get("/empresas/:idEmpresa/visao-geral", dashboardController.visaoGeral);
router.get("/empresas/:idEmpresa/historico", dashboardController.historico);

module.exports = router;
