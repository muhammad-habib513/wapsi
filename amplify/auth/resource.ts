import { defineAuth } from '@aws-amplify/backend';
import { SecretValue } from 'aws-cdk-lib';
import { postConfirmation } from './post-confirmation/resource';

// On Amplify Hosting builds, AWS_APP_ID and AWS_BRANCH are set automatically.
const LOCAL = 'http://localhost:5173/';
const urls = process.env.AWS_APP_ID
  ? [LOCAL, `https://${process.env.AWS_BRANCH}.${process.env.AWS_APP_ID}.amplifyapp.com/`]
  : [LOCAL];

// Reads Google credentials from environment variables instead of SSM,
// because SSM writes are blocked by an organization SCP on this AWS account.
const fromEnv = (name: string) =>
  ({
    resolve: () => SecretValue.unsafePlainText(process.env[name] ?? ''),
    resolvePath: () => {
      throw new Error('resolvePath is not supported for env secrets');
    },
  }) as never;

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        clientId: fromEnv('GOOGLE_CLIENT_ID'),
        clientSecret: fromEnv('GOOGLE_CLIENT_SECRET'),
        scopes: ['email', 'profile', 'openid'],
      },
      callbackUrls: urls,
      logoutUrls: urls,
    },
  },
  groups: ['Admins', 'Users'],
  triggers: { postConfirmation },
  access: (allow) => [allow.resource(postConfirmation).to(['addUserToGroup'])],
});
