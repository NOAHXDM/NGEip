import { logger } from "firebase-functions";
import { CallableRequest, onCall } from "firebase-functions/v2/https";

import { adminAuth, adminFirestore } from "../admin-app";
import { callableOptions, toHttpsError } from "../duty-roster/http";
import { AccountCreator, parseNewAccount } from "./service";

export function createAccountHandler(getCreator = () => new AccountCreator(adminFirestore(), adminAuth(), logger)) {
  return async (request: Pick<CallableRequest<unknown>, "auth" | "data">) => {
    try {
      return await getCreator().create(request.auth?.uid, parseNewAccount(request.data));
    } catch (error) {
      throw toHttpsError(error);
    }
  };
}

export const createUserAccount = onCall({ ...callableOptions, timeoutSeconds: 30 }, createAccountHandler());
