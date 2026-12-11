package ca.bc.gov.nrs.wfnews.api.model.v1;

import java.io.Serializable;

public interface AppVersionPolicy extends Serializable {
	PlatformVersionPolicy getAndroid();
	PlatformVersionPolicy getIos();
}
