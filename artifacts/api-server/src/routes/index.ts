import { Router, type IRouter } from "express";
import healthRouter from "./health";
import storageRouter from "./storage";
import branchesRouter from "./branches";
import menuRouter from "./menu";
import ordersRouter from "./orders";
import operationsRouter from "./operations";
import inventoryRouter from "./inventory";
import purchasingRouter from "./purchasing";
import hrRouter from "./hr";
import financeRouter from "./finance";
import rolesRouter from "./roles";
import authRouter from "./auth";
import billingRouter from "./billing";
import deliveryRouter from "./delivery";
import floorRouter from "./floor";
import desktopRouter from "./desktop";

const router: IRouter = Router();

router.use(healthRouter);
router.use(storageRouter);
router.use(branchesRouter);
router.use(menuRouter);
router.use(ordersRouter);
router.use(operationsRouter);
router.use(inventoryRouter);
router.use(purchasingRouter);
router.use(hrRouter);
router.use(financeRouter);
router.use(rolesRouter);
router.use(authRouter);
router.use(billingRouter);
router.use(deliveryRouter);
router.use(floorRouter);
router.use(desktopRouter);

export default router;
