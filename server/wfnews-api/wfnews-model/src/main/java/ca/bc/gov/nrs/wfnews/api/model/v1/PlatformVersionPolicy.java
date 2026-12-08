package ca.bc.gov.nrs.wfnews.api.model.v1;

import java.io.Serializable;

public interface PlatformVersionPolicy extends Serializable {
	Integer getLatestBuild();
	void setLatestBuild(Integer latestBuild);

	Integer getMinimumBuild();
	void setMinimumBuild(Integer minimumBuild);
}
