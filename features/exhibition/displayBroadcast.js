const privateTopicPrefix='spaceee-display-guardian-v2-';

export function displayBroadcastTopic(displayHash,guarded) {
  return (guarded ? privateTopicPrefix : 'spaceee-display-')+displayHash;
}

export function displayBroadcastOptions(topic) {
  return {config:{private:topic.startsWith(privateTopicPrefix)}};
}
