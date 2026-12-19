import { Router, type IRouter } from "express";
import healthRouter from "./health";
import meRouter from "./me";
import openaiKeyRouter from "./openaiKey";
import dashboardRouter from "./dashboard";
import knowledgeBasesRouter from "./knowledgeBases";
import documentsRouter from "./documents";
import messagesRouter from "./messages";
import analyticsRouter from "./analytics";
import publicRouter from "./public";
import feedbackRouter from "./feedback";
import billingRouter from "./billing";
import demoRouter from "./demo";
import embedRouter from "./embed";
import adminRouter, { redeemRouter } from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(meRouter);
router.use(openaiKeyRouter);
router.use(dashboardRouter);
router.use(knowledgeBasesRouter);
router.use(documentsRouter);
router.use(messagesRouter);
router.use(analyticsRouter);
router.use(publicRouter);
router.use(feedbackRouter);
router.use(billingRouter);
router.use(demoRouter);
router.use(embedRouter);
router.use(adminRouter);
router.use(redeemRouter);

export default router;
