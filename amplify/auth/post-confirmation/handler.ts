import type { PostConfirmationTriggerHandler } from 'aws-lambda';
import {
  CognitoIdentityProviderClient,
  AdminAddUserToGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';

const client = new CognitoIdentityProviderClient();

export const handler: PostConfirmationTriggerHandler = async (event) => {
  await client.send(
    new AdminAddUserToGroupCommand({
      GroupName: 'Users',
      Username: event.userName,
      UserPoolId: event.userPoolId,
    }),
  );
  console.log(JSON.stringify({ msg: 'added to Users group', user: event.userName }));
  return event;
};
