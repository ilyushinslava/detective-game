import { createContext } from "react";
import type { BugReportExtra } from "../utils/bugReport";

export const BugReportContext = createContext<BugReportExtra>({});
